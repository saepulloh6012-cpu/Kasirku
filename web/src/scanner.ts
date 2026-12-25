// Camera resources, kept apart so closing any dialog can release them.
export const scanner = { stream: null as MediaStream | null, frame: 0 };

export function stopBarcodeScanner() {
  if (scanner.frame) cancelAnimationFrame(scanner.frame);
  scanner.frame = 0;
  scanner.stream?.getTracks().forEach(t => t.stop());
  scanner.stream = null;
}
