import { Fragment, jsxDEV as reactJsxDEV } from 'react/jsx-dev-runtime'
import { translateProps } from './translate.js'

export { Fragment }
export const jsxDEV = (type, props, key, isStatic, source, self) =>
  reactJsxDEV(type, translateProps(type, props), key, isStatic, source, self)
