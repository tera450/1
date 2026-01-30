# Hitomi Helper Userscript

This is a small userscript (ES6+) that adds convenience tweaks, light
optimizations, and bulk download helpers for hitomi.la.

## Features

- Floating control panel
- Optimize toggle (reduces animations/transitions)
- Load lazy images on demand
- Bulk download with concurrency limits and cancel
- Copy page title and URL
- Optional scroll position restore per page

## Install

1. Install a userscript manager:
   - Tampermonkey or Violentmonkey
2. Create a new userscript.
3. Copy the contents of `hitomi-helper.user.js` into it.
4. Save and refresh hitomi.la.

## Keyboard Shortcuts

- Shift + O: toggle optimize
- Shift + L: load lazy images
- Shift + D: start download

## Configuration

At the top of `hitomi-helper.user.js` you can adjust:

- `downloadConcurrency`
- `downloadDelayMs`
- `maxAutoDownloads`
- `imageSelector`
- `urlRewrite` (use this to map thumbnails to full images)

## Notes

- Bulk downloads can be blocked by browser security settings. The
  Tampermonkey `GM_download` API is used when available.
- Be considerate of server load and terms of use.
