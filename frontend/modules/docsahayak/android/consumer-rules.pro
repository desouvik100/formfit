# PDFBox's optional JPX codec is absent. DocSahayak uses PDFBox for
# password protection, without decoding or encoding JPEG 2000 images.
-dontwarn com.gemalto.jp2.JP2Decoder
-dontwarn com.gemalto.jp2.JP2Encoder

# Room constructs WorkManager's database by name during provider startup.
# Ship with this module so Expo prebuild and EAS retain the release fix.
-keep class androidx.work.impl.WorkDatabase { *; }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class * extends androidx.room.RoomDatabase { *; }
-keep class androidx.work.impl.WorkDatabase_Impl$* { *; }
