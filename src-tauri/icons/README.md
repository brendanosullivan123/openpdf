# Icons

`source.svg` is the master. To regenerate the rasterized set:

```bash
npx -y @resvg/resvg-js-cli src-tauri/icons/source.svg --width 1024 --height 1024 --output src-tauri/icons/source.png
npx @tauri-apps/cli icon src-tauri/icons/source.png --output src-tauri/icons/
```

## Setting PDF BOS as the Windows default `.pdf` handler (one-time)

Windows 10/11 no longer lets installers register themselves as the default for a
file type. After `npm run install:local` finishes:

1. Settings → Apps → Default apps
2. Search "PDF BOS" (or `.pdf`)
3. Set PDF BOS as the handler for `.pdf`

Subsequent re-installs preserve this choice.
