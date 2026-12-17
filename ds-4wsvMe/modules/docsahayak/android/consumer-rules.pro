# PDFBox's optional JPX codec is absent. DocSahayak uses PDFBox for
# password protection, without decoding or encoding JPEG 2000 images.
-dontwarn com.gemalto.jp2.JP2Decoder
-dontwarn com.gemalto.jp2.JP2Encoder
