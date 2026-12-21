import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library'
import UPCEReader from '@zxing/library/esm/core/oned/UPCEReader'
const reader = new MultiFormatReader()
reader.setHints(
  new Map<DecodeHintType, unknown>([
    [
      DecodeHintType.POSSIBLE_FORMATS,
      [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E],
    ],
    [DecodeHintType.TRY_HARDER, true],
  ]),
)
export function decode(source: HTMLVideoElement | HTMLImageElement) {
  const width = 'videoWidth' in source ? source.videoWidth : source.naturalWidth
  const height = 'videoHeight' in source ? source.videoHeight : source.naturalHeight
  if (!width || !height) return
  const scale = Math.min(1, 1440 / Math.max(width, height))
  const w = Math.round(width * scale),
    h = Math.round(height * scale)
  const canvas = document.createElement('canvas')
  for (const rotate of [false, true]) {
    canvas.width = rotate ? h : w
    canvas.height = rotate ? w : h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    if (rotate) {
      ctx.translate(h, 0)
      ctx.rotate(Math.PI / 2)
    }
    ctx.drawImage(source, 0, 0, w, h)
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const gray = new Uint8ClampedArray(w * h)
    for (let i = 0; i < gray.length; i++)
      gray[i] = (rgba[i * 4] + 2 * rgba[i * 4 + 1] + rgba[i * 4 + 2]) >> 2
    try {
      const result = reader.decodeWithState(
        new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(gray, canvas.width, canvas.height))),
      )
      return result.getBarcodeFormat() === BarcodeFormat.UPC_E
        ? UPCEReader.convertUPCEtoUPCA(result.getText())
        : result.getText()
    } catch {
      /* No readable bars in this orientation. */
    } finally {
      reader.reset()
    }
  }
}
