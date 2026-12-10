declare module 'sql.js' {
  export interface Statement {
    bind(values?: Array<string | number | null | Uint8Array>): boolean;
    step(): boolean;
    getAsObject(): Record<string, unknown>;
    run(values?: Array<string | number | null | Uint8Array>): void;
    free(): boolean;
  }

  export interface Database {
    run(sql: string, params?: Array<string | number | null | Uint8Array>): Database;
    prepare(sql: string): Statement;
    export(): Uint8Array;
    close(): void;
  }

  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => Database;
  }

  export interface SqlJsConfig {
    locateFile?: (file: string, prefix?: string) => string;
    wasmBinary?: Buffer | ArrayBuffer | Uint8Array;
  }

  export default function initSqlJs(config?: SqlJsConfig): Promise<SqlJsStatic>;
}
