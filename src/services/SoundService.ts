import { Audio } from 'expo-av';
import type { AmbientSoundType } from '@/types';

/**
 * Ambient sound mixer.
 *
 * Plays looping ambient audio during Focus phases. Sounds are bundled locally
 * under assets/sounds/ (add your own .mp3 files — see assets/sounds/README.md).
 *
 * Notes:
 * - We configure the audio session for playback-in-silent-mode so focus audio
 *   works even when the hardware mute switch is on (iOS).
 * - Only one ambient track plays at a time.
 * - The service is intentionally small; if you want volume mixing across
 *   multiple tracks, extend `play()` to manage multiple Sound instances.
 */

// Static require map. Replace/extend with your own bundled assets.
// The files don't have to exist at typecheck time in this scaffold, but they
// must exist at runtime. See assets/sounds/README.md.
const SOUND_SOURCES: Partial<Record<AmbientSoundType, any>> = {
  // rain: require('../../assets/sounds/rain.mp3'),
  // cafe: require('../../assets/sounds/cafe.mp3'),
  // lofi: require('../../assets/sounds/lofi.mp3'),
  // white_noise: require('../../assets/sounds/white-noise.mp3'),
};

// Optional remote fallback URLs (royalty-free placeholders). Useful for dev.
// Replace with your own licensed assets under assets/sounds/ before shipping.
// Note: lofi falls back to white noise remotely until assets/sounds/lofi.mp3 is added.
const REMOTE_FALLBACKS: Partial<Record<AmbientSoundType, string>> = {
  rain: 'https://assets.mixkit.co/active_storage/sfx/212/212-preview.mp3',
  cafe: 'https://assets.mixkit.co/active_storage/sfx/2393/2393-preview.mp3',
  lofi: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3',
  white_noise: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3',
};

class SoundServiceImpl {
  private sound: Audio.Sound | null = null;
  private currentType: AmbientSoundType = 'none';
  private isLoaded = false;
  private isPlaying = false;

  async configure() {
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        staysActiveInBackground: true,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });
    } catch (e) {
      console.warn('[SoundService] Failed to set audio mode', e);
    }
  }

  async play(type: AmbientSoundType): Promise<void> {
    if (type === 'none') {
      await this.stop();
      return;
    }
    if (this.isPlaying && this.currentType === type) return;

    // Switch tracks.
    await this.stop();
    this.currentType = type;

    const source = SOUND_SOURCES[type] ?? (REMOTE_FALLBACKS[type] ? { uri: REMOTE_FALLBACKS[type] } : null);
    if (!source) {
      console.warn(`[SoundService] No audio source configured for "${type}". Add an asset to assets/sounds/.`);
      return;
    }

    try {
      await this.configure();
      const { sound } = await Audio.Sound.createAsync(
        source,
        {
          shouldPlay: true,
          isLooping: true,
          volume: 0.6,
        },
        this.onPlaybackStatusUpdate,
      );
      this.sound = sound;
      this.isLoaded = true;
      this.isPlaying = true;
    } catch (e) {
      console.warn('[SoundService] Failed to play sound', e);
      this.sound = null;
      this.isLoaded = false;
      this.isPlaying = false;
    }
  }

  async stop(): Promise<void> {
    const s = this.sound;
    this.sound = null;
    this.isLoaded = false;
    this.isPlaying = false;
    this.currentType = 'none';

    if (!s) return;
    try {
      const status = await s.getStatusAsync();
      if (status.isLoaded) {
        await s.stopAsync();
        await s.unloadAsync();
      }
    } catch (e) {
      // Sound may already be unloaded; ignore.
      console.warn('[SoundService] stop() cleanup warning', e);
    }
  }

  async setVolume(volume: number): Promise<void> {
    const clamped = Math.min(1, Math.max(0, volume));
    if (!this.sound || !this.isLoaded) return;
    try {
      await this.sound.setVolumeAsync(clamped);
    } catch (e) {
      console.warn('[SoundService] setVolume failed', e);
    }
  }

  getCurrentType(): AmbientSoundType {
    return this.currentType;
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private onPlaybackStatusUpdate = (status: any) => {
    if (!status?.isLoaded) {
      this.isLoaded = false;
      this.isPlaying = false;
      return;
    }
    this.isPlaying = Boolean(status.isPlaying);
  };
}

export const SoundService = new SoundServiceImpl();
