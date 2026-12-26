import { AsyncLocalStorage } from "node:async_hooks";

const origin = new AsyncLocalStorage<"command_center">();

export function withCommandCenterOrigin<T>(run: () => Promise<T>) {
  return origin.run("command_center", run);
}

export function webOperationOrigin() {
  return origin.getStore() ?? "web";
}
