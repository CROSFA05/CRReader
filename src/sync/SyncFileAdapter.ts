export interface SyncFileAdapter {
  isLinked(): Promise<boolean>;
  link(): Promise<void>;
  unlink(): Promise<void>;
  read(): Promise<string | null>;
  write(content: string): Promise<void>;
  describe(): Promise<{ name: string; lastModified?: number } | null>;
}