import { glob, globSync } from 'glob'
import type { RimrafAsyncOptions, RimrafSyncOptions } from './opt-arg.js'
import { optArg, optArgSync } from './opt-arg.js'
import type { PathLike } from './path-arg.js'
import { pathArg } from './path-arg.js'
import { rimrafManual, rimrafManualSync } from './rimraf-manual.js'
import {
  rimrafMoveRemove,
  rimrafMoveRemoveSync,
} from './rimraf-move-remove.js'
import { rimrafNative, rimrafNativeSync } from './rimraf-native.js'
import { rimrafPosix, rimrafPosixSync } from './rimraf-posix.js'
import { rimrafWindows, rimrafWindowsSync } from './rimraf-windows.js'
import { useNative, useNativeSync } from './use-native.js'
import { isStrings } from './is-strings.js'

export type { PathLike } from './path-arg.js'

export type {
  RimrafAsyncOptions,
  RimrafOptions,
  RimrafSyncOptions,
} from './opt-arg.js'

export { assertRimrafOptions, isRimrafOptions } from './opt-arg.js'

const wrap = (
  fn: (p: string, o: RimrafAsyncOptions) => Promise<boolean>,
) => {
  const rimraf = async (
    path: string | string[],
    opt?: RimrafAsyncOptions,
  ): Promise<boolean> => {
    const options = optArg(opt)
    if (options.glob && isStrings(path)) {
      path = await glob(path, options.glob)
    }
    // check every path before deleting any of them, so that an
    // invalid entry does not leave earlier deletions running
    // after the call has already rejected
    const paths = (Array.isArray(path) ? path : [path]).map(p =>
      pathArg(p, options),
    )
    return !!(await Promise.all(paths.map(p => fn(p, options)))).reduce(
      (a, b) => a && b,
      true,
    )
  }
  return rimraf
}

const wrapSync = (fn: (p: string, o: RimrafSyncOptions) => boolean) => {
  const rimraf = (
    path: PathLike | PathLike[],
    opt?: RimrafSyncOptions,
  ): boolean => {
    const options = optArgSync(opt)
    if (options.glob && isStrings(path)) {
      path = globSync(path, options.glob)
    }
    const paths = (Array.isArray(path) ? path : [path]).map(p =>
      pathArg(p, options),
    )
    return !!paths.map(p => fn(p, options)).reduce((a, b) => a && b, true)
  }
  return rimraf
}

export const nativeSync = wrapSync(rimrafNativeSync)
export const native = Object.assign(wrap(rimrafNative), {
  sync: nativeSync,
})

export const manualSync = wrapSync(rimrafManualSync)
export const manual = Object.assign(wrap(rimrafManual), {
  sync: manualSync,
})

export const windowsSync = wrapSync(rimrafWindowsSync)
export const windows = Object.assign(wrap(rimrafWindows), {
  sync: windowsSync,
})

export const posixSync = wrapSync(rimrafPosixSync)
export const posix = Object.assign(wrap(rimrafPosix), { sync: posixSync })

export const moveRemoveSync = wrapSync(rimrafMoveRemoveSync)
export const moveRemove = Object.assign(wrap(rimrafMoveRemove), {
  sync: moveRemoveSync,
})

export const rimrafSync = wrapSync((path, opt) =>
  useNativeSync(opt)
    ? rimrafNativeSync(path, opt)
    : rimrafManualSync(path, opt),
)
export const sync = rimrafSync

const rimraf_ = wrap((path, opt) =>
  useNative(opt) ? rimrafNative(path, opt) : rimrafManual(path, opt),
)
export const rimraf = Object.assign(rimraf_, {
  rimraf: rimraf_,
  sync: rimrafSync,
  rimrafSync: rimrafSync,
  manual,
  manualSync,
  native,
  nativeSync,
  posix,
  posixSync,
  windows,
  windowsSync,
  moveRemove,
  moveRemoveSync,
})
rimraf.rimraf = rimraf
