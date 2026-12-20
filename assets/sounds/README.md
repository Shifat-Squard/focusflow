# Ambient sound assets

Place royalty-free loopable audio files here and uncomment the matching entries in
`src/services/SoundService.ts`.

Recommended filenames:
- `rain.mp3`
- `cafe.mp3`
- `lofi.mp3`
- `white-noise.mp3`

Guidelines:
- Use seamless loops (no audible click at loop point).
- Normalize volume to avoid jarring transitions.
- Keep files small (128-192 kbps MP3 is plenty for ambient loops).
- Ensure you have redistribution rights for any audio you bundle.

The service also supports remote fallback URLs for development, but you should
bundle licensed assets before shipping.
