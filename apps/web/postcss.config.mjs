import tailwindcss from 'tailwindcss'

export default {
  plugins: [
    tailwindcss({
      content: {
        relative: true,
        files: [
          './index.html',
          './src/**/*.{ts,tsx}',
          '../../packages/ui/src/**/*.{ts,tsx}',
        ],
      },
    }),
  ],
}
