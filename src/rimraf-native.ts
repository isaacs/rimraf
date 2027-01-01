import type { RimrafAsyncOptions, RimrafSyncOptions } from './index.js'
import { promises, rmSync } from './fs.js'
const { rm } = promises

// NB: node will raise the "no rm cwd" error for us

// fs.rm has no filter or signal support, and it ignores options
// it does not know, so check for them here instead of silently
// deleting everything anyway
const nativeOpt = (opt: RimrafAsyncOptions) => {
  if (opt.filter) {
    throw new Error('native implementation does not support filter')
  }
  opt.signal?.throwIfAborted()
  const rest = { ...opt }
  delete rest.filter
  delete rest.signal
  return rest
}

export const rimrafNative = async (
  path: string,
  opt: RimrafAsyncOptions,
): Promise<boolean> => {
  await rm(path, {
    ...nativeOpt(opt),
    force: true,
    recursive: true,
  })
  return true
}

export const rimrafNativeSync = (
  path: string,
  opt: RimrafSyncOptions,
): boolean => {
  rmSync(path, {
    ...nativeOpt(opt),
    force: true,
    recursive: true,
  })
  return true
}
