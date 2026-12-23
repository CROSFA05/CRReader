export interface SyncFileAdapter {
  isLinked(): Promise<boolean>;
  link(options?: { create?: boolean }): Promise<void>;
  unlink(): Promise<void>;
  read(): Promise<string | null>;
  write(content: string): Promise<void>;
  describe(): Promise<{ name: string; lastModified?: number } | null>;
  backup?(content: string): Promise<void>;
}
