export class RecordingLogger {
  readonly warnings: { readonly record: unknown; readonly message: string | undefined }[] = [];

  warn(record: unknown, message?: string): void {
    this.warnings.push({ record, message });
  }
}
