import resolve from '@rollup/plugin-node-resolve'
import commonjs from '@rollup/plugin-commonjs'
import typescript from '@rollup/plugin-typescript'
import postcss from 'rollup-plugin-postcss'
import terser from '@rollup/plugin-terser'

const production = !process.env.ROLLUP_WATCH

export default {
  input: 'src/index.ts',
  output: [
    {
      file: 'dist/chat-sdk.umd.js',
      format: 'umd',
      name: 'ChatSDK',
      sourcemap: !production
    },
    {
      file: 'dist/chat-sdk.esm.js',
      format: 'es',
      sourcemap: !production
    }
  ],
  plugins: [
    resolve({
      browser: true,
      preferBuiltins: false
    }),
    commonjs(),
    typescript({
      tsconfig: './tsconfig.json',
      declaration: true,
      declarationDir: 'dist/types',
      rootDir: 'src'
    }),
    postcss({
      extract: true,
      minimize: production,
      sourceMap: !production
    }),
    production && terser()
  ].filter(Boolean),
  external: []
}
