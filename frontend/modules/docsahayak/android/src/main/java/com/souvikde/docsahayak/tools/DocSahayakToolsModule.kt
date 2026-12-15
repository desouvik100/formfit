package com.souvikde.docsahayak.tools

import android.app.Activity
import android.content.ContentValues
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.google.mlkit.vision.segmentation.Segmentation
import com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.AccessPermission
import com.tom_roush.pdfbox.pdmodel.encryption.StandardProtectionPolicy
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit

class DocSahayakToolsModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)
  private var scanPromise: Promise? = null
  private val scanCode = 47321

  private fun cacheFile(uri: String): File {
    val file = File(requireNotNull(Uri.parse(uri).path)).canonicalFile
    require(file.path.startsWith(context.cacheDir.canonicalPath + File.separator))
    return file
  }

  private fun output(extension: String, write: (File) -> Unit): String {
    val file = File.createTempFile("docsahayak_", extension, context.cacheDir)
    try {
      write(file)
      check(file.length() > 0)
      return Uri.fromFile(file).toString()
    } catch (e: Exception) {
      file.delete()
      throw e
    }
  }

  override fun definition() = ModuleDefinition {
    Name("DocSahayakTools")
    registerAnalytics { context.applicationContext }

    AsyncFunction("publishDownload") { source: String, name: String ->
      require(Build.VERSION.SDK_INT >= 29)
      val uri = Uri.parse(source)
      require(uri.scheme == "file")
      val file = File(requireNotNull(uri.path)).canonicalFile
      val exports = File(appContext.persistentFilesDirectory, "docsahayak_exports").canonicalFile
      require(file.parentFile == exports && file.isFile && file.length() > 0)
      require(name == File(name).name && !name.contains('\\') && !name.startsWith("."))
      val mime = when (name.substringAfterLast('.').lowercase()) {
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        "png" -> "image/png"
        "pdf" -> "application/pdf"
        "zip" -> "application/zip"
        "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        else -> error("Unsupported export type")
      }
      val resolver = context.contentResolver
      val values = ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, name)
        put(MediaStore.MediaColumns.MIME_TYPE, mime)
        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/DocSahayak/")
        put(MediaStore.MediaColumns.IS_PENDING, 1)
      }
      val target = requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values))
      try {
        val size = file.length()
        val bytes = file.inputStream().use { input ->
          requireNotNull(resolver.openOutputStream(target, "w")).use { output ->
            input.copyTo(output, 65536)
          }
        }
        check(bytes == size && bytes > 0)
        values.clear()
        values.put(MediaStore.MediaColumns.IS_PENDING, 0)
        check(resolver.update(target, values, null, null) == 1)
        target.toString()
      } catch (e: Exception) {
        runCatching { resolver.delete(target, null, null) }
        throw e
      }
    }

    AsyncFunction("scan") { promise: Promise ->
      val activity = requireNotNull(appContext.currentActivity)
      val options = GmsDocumentScannerOptions.Builder()
        .setGalleryImportAllowed(true).setPageLimit(12)
        .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_PDF)
        .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL).build()
      activity.runOnUiThread {
        if (scanPromise != null) {
          promise.reject("BUSY", "Scanner is open", null)
          return@runOnUiThread
        }
        scanPromise = promise
        GmsDocumentScanning.getClient(options).getStartScanIntent(activity)
          .addOnSuccessListener { intent ->
            try {
              activity.startIntentSenderForResult(intent, scanCode, null, 0, 0, 0)
            } catch (e: Exception) {
              scanPromise = null
              promise.reject("SCAN", "Cannot start scanner", e)
            }
          }.addOnFailureListener { e ->
            scanPromise = null
            promise.reject("SCAN", "Scanner requires compatible Google Play services", e)
          }
      }
    }

    OnActivityResult { _, result ->
      if (result.requestCode == scanCode) {
        val pending = scanPromise
        scanPromise = null
        val uri = if (result.resultCode == Activity.RESULT_OK)
          GmsDocumentScanningResult.fromActivityResultIntent(result.data)?.pdf?.uri else null
        pending?.resolve(uri?.toString() ?: "")
      }
    }

    // Expo AsyncFunction runs on its module queue, away from the UI thread.
    AsyncFunction("recognize") { uri: String ->
      val input = InputImage.fromFilePath(context, Uri.fromFile(cacheFile(uri)))
      val client = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        Tasks.await(client.process(input), 60, TimeUnit.SECONDS).text
      } finally { client.close() }
    }

    AsyncFunction("portrait") { uri: String ->
      val bitmap = requireNotNull(BitmapFactory.decodeFile(cacheFile(uri).path))
      val options = SelfieSegmenterOptions.Builder()
        .setDetectorMode(SelfieSegmenterOptions.SINGLE_IMAGE_MODE).build()
      val segmenter = Segmentation.getClient(options)
      try {
        val mask = Tasks.await(segmenter.process(InputImage.fromBitmap(bitmap, 0)), 60, TimeUnit.SECONDS)
        val w = bitmap.width
        val h = bitmap.height
        require(mask.width == w && mask.height == h)
        val confidence = mask.buffer
        confidence.rewind()
        val pixels = IntArray(w*h)
        bitmap.getPixels(pixels, 0, w, 0, 0, w, h)
        for (i in pixels.indices) {
          val alpha = (confidence.float.coerceIn(0f, 1f)*255).toInt()
          pixels[i] = (pixels[i] and 0x00ffffff) or (alpha shl 24)
        }
        val result = Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888)
        try {
          output(".png") { file ->
            file.outputStream().use { check(result.compress(Bitmap.CompressFormat.PNG, 100, it)) }
          }
        } finally { result.recycle() }
      } finally { bitmap.recycle(); segmenter.close() }
    }

    AsyncFunction("protect") { uri: String, password: String ->
      require(password.length in 8..64)
      PDFBoxResourceLoader.init(context)
      val file = cacheFile(uri)
      require(file.length() in 1L..15728640L)
      PDDocument.load(file).use { doc ->
        require(!doc.isEncrypted)
        val policy = StandardProtectionPolicy(UUID.randomUUID().toString(), password, AccessPermission())
        policy.setEncryptionKeyLength(256)
        doc.protect(policy)
        output(".pdf") { doc.save(it) }
      }
    }

    AsyncFunction("mask") { uri: String, x: Double, y: Double, width: Double, height: Double ->
      require(x >= 0 && y >= 0 && width > 0 && height > 0 && x+width <= 1.00001 && y+height <= 1.00001)
      val opts = BitmapFactory.Options().apply { inMutable = true }
      val bitmap = requireNotNull(BitmapFactory.decodeFile(cacheFile(uri).path, opts))
      try {
        val w = bitmap.width.toFloat()
        val h = bitmap.height.toFloat()
        android.graphics.Canvas(bitmap).drawRect((x*w).toFloat(), (y*h).toFloat(),
          ((x+width)*w).toFloat(), ((y+height)*h).toFloat(), android.graphics.Paint().apply { color = android.graphics.Color.BLACK })
        output(".png") { file ->
          file.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
        }
      } finally { bitmap.recycle() }
    }
  }
}
