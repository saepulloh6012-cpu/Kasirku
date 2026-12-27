// WebView Android tidak punya BarcodeDetector: disediakan di sini memakai ZXing (MIT), tanpa internet.
(() => {
  if ('BarcodeDetector' in window || !window.ZXing) return;
  const Z = window.ZXing, F = Z.BarcodeFormat;
  const map = { ean_13: F.EAN_13, ean_8: F.EAN_8, upc_a: F.UPC_A, upc_e: F.UPC_E, code_128: F.CODE_128, code_39: F.CODE_39, itf: F.ITF, qr_code: F.QR_CODE };
  const canvas = document.createElement('canvas');
  window.BarcodeDetector = class {
    static async getSupportedFormats() { return Object.keys(map); }
    constructor(options) {
      this.reader = new Z.MultiFormatReader();
      this.reader.setHints(new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, (options?.formats || Object.keys(map)).map(f => map[f])], [Z.DecodeHintType.TRY_HARDER, true]]));
    }
    async detect(source) {
      const w = source.videoWidth || source.width, h = source.videoHeight || source.height;
      // Cukup ±8 kali per detik agar HP tidak panas.
      if (!w || Date.now() - (this.last || 0) < 120) return [];
      this.last = Date.now();
      const scale = Math.min(1, 800 / w);
      canvas.width = w * scale; canvas.height = h * scale;
      canvas.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, canvas.width, canvas.height);
      try {
        const bitmap = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)));
        return [{ rawValue: this.reader.decodeWithState(bitmap).getText() }];
      } catch { return []; }
    }
  };
})();
