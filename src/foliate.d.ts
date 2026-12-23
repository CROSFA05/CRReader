declare module '*/foliate-js/overlayer.js' {
  export const Overlayer: any;
}

declare module '*/foliate-js/epubcfi.js' {
  export const fake: {
    fromIndex: (index: number) => string;
  };
  export function joinIndir(from: string, to: string): string;
  export function fromRange(range: Range): string;
  export function parse(cfi: string): unknown;
  export function toRange(doc: Document, parts: unknown): Range | number | null;
}

declare module '*/foliate-js/view.js' {
  export const makeBook: (file: File) => Promise<any>;
  export class View extends HTMLElement {
    open(book: any): Promise<void>;
    init(options: { lastLocation?: string; showTextStart?: boolean }): Promise<void>;
    goLeft(): Promise<void>;
    goRight(): Promise<void>;
    prev(distance?: number): Promise<void>;
    next(distance?: number): Promise<void>;
    goTo(target: string | number): Promise<void>;
    addAnnotation(annotation: { value: string; color?: string; note?: string }): Promise<void>;
    deleteAnnotation(annotation: { value: string }): Promise<void>;
    getCFI(index: number, range: Range): string;
    search(options: { query: string }): AsyncIterable<any>;
    clearSearch(): void;
    close(): void;
    renderer?: {
      setStyles?: (styles: string | Record<string, unknown>) => void;
      getContents?: () => Array<{ doc?: Document; index?: number; overlayer?: unknown }>;
      render?: () => void;
    };
  }
  export default View;
}

declare namespace React {
  namespace JSX {
    interface IntrinsicElements {
      'foliate-view': any;
    }
  }
}
