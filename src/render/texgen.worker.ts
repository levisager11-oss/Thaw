// Makes the textures' pixels off the main thread while the game builds the lake (see texwork.ts).
import { texData, type TexKind } from './texgen';

const scope = self as unknown as { onmessage: ((e: MessageEvent<{ kind: TexKind; n: number }[]>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };
scope.onmessage = (e) => {
  for (const { kind, n } of e.data) {
    const data = texData(kind, n);
    scope.postMessage({ kind, data }, [data.buffer]);
  }
};
scope.postMessage({ hello: true });   // running: the game may go on building
