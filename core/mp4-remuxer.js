// core/mp4-remuxer.js — Zero-dependency In-Browser Fragmented MP4 (fMP4) -> Standard Fast-Start MP4 Remuxer
// Fixes two notorious browser MediaRecorder MP4 bugs (Safari/WebKit iso5/hlsf & Chrome fMP4):
//   1) Safari/WebKit trun.sample_duration uint32 underflow (0xFFFFFFFF / -1 tick => 82.8 days per bad frame,
//      causing 6.8-year timelines, QuickTime playback failure, and frozen/broken video in editors)
//   2) Fragmented MP4 missing mvhd/tkhd/mdhd duration & standard seek tables (stts/stss/stsc/stsz/stco)
//
// Operates with minimal RAM (< 2 MB even on 500 MB 4K recordings) by reading only container headers
// (ftyp, moov, moof) and assembling the single standard mdat via zero-copy Blob slices!

function readU32(view, off) {
  return view.getUint32(off, false);
}

function readI32(view, off) {
  return view.getInt32(off, false);
}

function readU64(view, off) {
  const hi = view.getUint32(off, false);
  const lo = view.getUint32(off + 4, false);
  return hi * 4294967296 + lo;
}

function readType(bytes, off) {
  return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
}

function parseChildBoxes(bytes, start, end) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = readU32(view, pos);
    const type = readType(bytes, pos + 4);
    let hdrSize = 8;
    if (size === 1) {
      if (pos + 16 > end) break;
      size = readU64(view, pos + 8);
      hdrSize = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < hdrSize || pos + size > end) break;
    out.push({ type, start: pos, contentStart: pos + hdrSize, end: pos + size, size });
    pos += size;
  }
  return out;
}

function findBox(bytes, start, end, targetType) {
  const children = parseChildBoxes(bytes, start, end);
  for (const b of children) {
    if (b.type === targetType) return b;
  }
  return null;
}

function makeBox(type, payloadParts) {
  let payloadLen = 0;
  for (const p of payloadParts) payloadLen += p.byteLength;
  const total = 8 + payloadLen;
  const buf = new Uint8Array(total);
  const view = new DataView(buf.buffer);
  view.setUint32(0, total, false);
  buf[4] = type.charCodeAt(0);
  buf[5] = type.charCodeAt(1);
  buf[6] = type.charCodeAt(2);
  buf[7] = type.charCodeAt(3);
  let off = 8;
  for (const p of payloadParts) {
    buf.set(p, off);
    off += p.byteLength;
  }
  return buf;
}

function makeFullBox(type, version, flags, payloadParts) {
  const hdr = new Uint8Array(4);
  hdr[0] = version & 0xff;
  hdr[1] = (flags >>> 16) & 0xff;
  hdr[2] = (flags >>> 8) & 0xff;
  hdr[3] = flags & 0xff;
  return makeBox(type, [hdr, ...payloadParts]);
}

function u32Bytes(val) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, val >>> 0, false);
  return b;
}

function buildFtypBox() {
  const payload = new Uint8Array(20);
  const writeStr = (off, s) => {
    for (let i = 0; i < 4; i++) payload[off + i] = s.charCodeAt(i);
  };
  writeStr(0, 'isom');
  new DataView(payload.buffer).setUint32(4, 0x00000200, false);
  writeStr(8, 'isom');
  writeStr(12, 'iso2');
  writeStr(16, 'avc1');
  const compat4 = new Uint8Array(4);
  for (let i = 0; i < 4; i++) compat4[i] = 'mp41'.charCodeAt(i);
  return makeBox('ftyp', [payload, compat4]);
}

function patchDurationInFullBox(rawBoxBytes, durationOffsetV0, durationOffsetV1, newDuration) {
  const copy = new Uint8Array(rawBoxBytes);
  const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  const version = copy[8];
  const clamped = Math.max(0, Math.round(newDuration));
  if (version === 0) {
    view.setUint32(8 + durationOffsetV0, Math.min(0xffffffff, clamped), false);
  } else {
    const hi = Math.floor(clamped / 4294967296);
    const lo = clamped >>> 0;
    view.setUint32(8 + durationOffsetV1, hi, false);
    view.setUint32(8 + durationOffsetV1 + 4, lo, false);
  }
  return copy;
}

function parseTrackMetaFromMoov(moovBytes) {
  const view = new DataView(moovBytes.buffer, moovBytes.byteOffset, moovBytes.byteLength);
  const mvhdBox = findBox(moovBytes, 8, moovBytes.byteLength, 'mvhd');
  if (!mvhdBox) throw new Error('Missing mvhd in moov');
  const mvhdVer = moovBytes[mvhdBox.contentStart];
  const movieTimescale = readU32(view, mvhdBox.contentStart + (mvhdVer === 0 ? 12 : 20)) || 1000;
  const mvhdRaw = moovBytes.slice(mvhdBox.start, mvhdBox.end);

  // Parse mvex/trex defaults
  const trexMap = new Map();
  const mvexBox = findBox(moovBytes, 8, moovBytes.byteLength, 'mvex');
  if (mvexBox) {
    for (const child of parseChildBoxes(moovBytes, mvexBox.contentStart, mvexBox.end)) {
      if (child.type === 'trex' && child.end - child.contentStart >= 24) {
        const tid = readU32(view, child.contentStart + 4);
        trexMap.set(tid, {
          defaultSampleDescriptionIndex: readU32(view, child.contentStart + 8) || 1,
          defaultSampleDuration: readU32(view, child.contentStart + 12),
          defaultSampleSize: readU32(view, child.contentStart + 16),
          defaultSampleFlags: readU32(view, child.contentStart + 20),
        });
      }
    }
  }

  // Parse each trak
  const tracks = [];
  for (const child of parseChildBoxes(moovBytes, 8, moovBytes.byteLength)) {
    if (child.type !== 'trak') continue;
    const tkhdBox = findBox(moovBytes, child.contentStart, child.end, 'tkhd');
    const mdiaBox = findBox(moovBytes, child.contentStart, child.end, 'mdia');
    if (!tkhdBox || !mdiaBox) continue;

    const tkhdVer = moovBytes[tkhdBox.contentStart];
    const trackId = readU32(view, tkhdBox.contentStart + (tkhdVer === 0 ? 12 : 20));
    const mdhdBox = findBox(moovBytes, mdiaBox.contentStart, mdiaBox.end, 'mdhd');
    const hdlrBox = findBox(moovBytes, mdiaBox.contentStart, mdiaBox.end, 'hdlr');
    const minfBox = findBox(moovBytes, mdiaBox.contentStart, mdiaBox.end, 'minf');
    if (!mdhdBox || !hdlrBox || !minfBox) continue;

    const mdhdVer = moovBytes[mdhdBox.contentStart];
    const timescale = readU32(view, mdhdBox.contentStart + (mdhdVer === 0 ? 12 : 20)) || 1000;
    const handler = readType(moovBytes, hdlrBox.contentStart + 8);

    const stblBox = findBox(moovBytes, minfBox.contentStart, minfBox.end, 'stbl');
    if (!stblBox) continue;
    const stsdBox = findBox(moovBytes, stblBox.contentStart, stblBox.end, 'stsd');
    if (!stsdBox) continue;

    // Preserve media header (vmhd/smhd/nmhd/hmhd) and dinf verbatim from minf
    const minfNonStbl = [];
    for (const mb of parseChildBoxes(moovBytes, minfBox.contentStart, minfBox.end)) {
      if (mb.type !== 'stbl') {
        minfNonStbl.push(moovBytes.slice(mb.start, mb.end));
      }
    }

    const trex = trexMap.get(trackId) || {
      defaultSampleDescriptionIndex: 1,
      defaultSampleDuration: 0,
      defaultSampleSize: 0,
      defaultSampleFlags: 0,
    };

    tracks.push({
      trackId,
      handler,
      timescale,
      trex,
      tkhdRaw: moovBytes.slice(tkhdBox.start, tkhdBox.end),
      mdhdRaw: moovBytes.slice(mdhdBox.start, mdhdBox.end),
      hdlrRaw: moovBytes.slice(hdlrBox.start, hdlrBox.end),
      minfNonStbl,
      stsdRaw: moovBytes.slice(stsdBox.start, stsdBox.end),
      fragments: [], // { moofIdx, tfdt, truns: [{ srcFileOffset, samples: [{ dur, size, cts, isSync }] }] }
    });
  }

  return { movieTimescale, mvhdRaw, tracks };
}

function parseMoofIntoTracks(moofBytes, moofFileOffset, moofIdx, trackById, fallbackMdatPayloadStart = moofFileOffset) {
  const view = new DataView(moofBytes.buffer, moofBytes.byteOffset, moofBytes.byteLength);
  for (const child of parseChildBoxes(moofBytes, 8, moofBytes.byteLength)) {
    if (child.type !== 'traf') continue;

    let trackId = null;
    let baseDataOffset = moofFileOffset;
    let hasExplicitBaseOffset = false;
    let defaultSampleDuration = null;
    let defaultSampleSize = null;
    let defaultSampleFlags = null;
    let tfdt = null;
    const trunBoxes = [];

    for (const sub of parseChildBoxes(moofBytes, child.contentStart, child.end)) {
      if (sub.type === 'tfhd') {
        const flags = readU32(view, sub.contentStart) & 0xffffff;
        trackId = readU32(view, sub.contentStart + 4);
        let p = sub.contentStart + 8;
        if (flags & 0x000001) {
          baseDataOffset = readU64(view, p);
          hasExplicitBaseOffset = true;
          p += 8;
        }
        if (flags & 0x000002) p += 4; // sample-description-index
        if (flags & 0x000008) {
          defaultSampleDuration = readU32(view, p);
          p += 4;
        }
        if (flags & 0x000010) {
          defaultSampleSize = readU32(view, p);
          p += 4;
        }
        if (flags & 0x000020) {
          defaultSampleFlags = readU32(view, p);
          p += 4;
        }
      } else if (sub.type === 'tfdt') {
        const ver = moofBytes[sub.contentStart];
        tfdt = ver === 0
          ? readU32(view, sub.contentStart + 4)
          : readU64(view, sub.contentStart + 4);
      } else if (sub.type === 'trun') {
        trunBoxes.push(sub);
      }
    }

    const track = trackById.get(trackId);
    if (!track || trunBoxes.length === 0) continue;

    const defDur = defaultSampleDuration ?? track.trex.defaultSampleDuration ?? 0;
    const defSize = defaultSampleSize ?? track.trex.defaultSampleSize ?? 0;
    const defFlags = defaultSampleFlags ?? track.trex.defaultSampleFlags ?? 0;

    let runningOffset = hasExplicitBaseOffset ? baseDataOffset : fallbackMdatPayloadStart;
    const parsedTruns = [];

    for (const tb of trunBoxes) {
      const ver = moofBytes[tb.contentStart];
      const flags = readU32(view, tb.contentStart) & 0xffffff;
      const sampleCount = readU32(view, tb.contentStart + 4);
      let p = tb.contentStart + 8;

      let dataOffset = 0;
      if (flags & 0x000001) {
        dataOffset = readI32(view, p);
        p += 4;
      }
      let firstSampleFlags = null;
      if (flags & 0x000004) {
        firstSampleFlags = readU32(view, p);
        p += 4;
      }

      const chunkFileOffset = (flags & 0x000001)
        ? (baseDataOffset + dataOffset)
        : runningOffset;

      const samples = [];
      let totalChunkBytes = 0;

      for (let i = 0; i < sampleCount; i++) {
        let dur = defDur;
        let size = defSize;
        let sFlags = (i === 0 && firstSampleFlags !== null) ? firstSampleFlags : defFlags;
        let cts = 0;

        if (flags & 0x000100) {
          dur = readU32(view, p);
          p += 4;
        }
        if (flags & 0x000200) {
          size = readU32(view, p);
          p += 4;
        }
        if (flags & 0x000400) {
          sFlags = readU32(view, p);
          p += 4;
        }
        if (flags & 0x000800) {
          cts = ver === 0 ? readU32(view, p) : readI32(view, p);
          p += 4;
        }

        // ISO 14496-12: bit 16 (0x00010000) is sample_is_non_sync_sample
        const isSync = track.handler !== 'vide'
          ? true
          : ((sFlags & 0x00010000) === 0);

        samples.push({ dur, size, cts, isSync });
        totalChunkBytes += size;
      }

      runningOffset = chunkFileOffset + totalChunkBytes;
      if (samples.length > 0 && totalChunkBytes > 0) {
        parsedTruns.push({ srcFileOffset: chunkFileOffset, byteLength: totalChunkBytes, samples });
      }
    }

    if (parsedTruns.length > 0) {
      track.fragments.push({ moofIdx, tfdt, truns: parsedTruns });
    }
  }
}

/**
 * Sanitizes corrupted sample durations across all fragments of a track:
 * - Fixes Safari/WebKit 0xFFFFFFFF (-1) uint32 underflow on fragment tail frames
 * - Clamps zero or absurd (> 10s) sample durations using next_tfdt - tfdt or median valid duration
 * - Keeps cumulative duration tightly aligned to tfdt so audio & video never drift out of sync!
 */
function sanitizeTrackFragments(track) {
  const frags = track.fragments;
  if (frags.length === 0) return { fixedCount: 0, totalDuration: 0, firstTfdt: 0 };

  const maxReasonableDur = Math.max(1000, track.timescale * 10);
  let fixedCount = 0;

  // Estimate global typical frame duration as safe fallback
  const goodSampleDurs = [];
  for (const fr of frags) {
    for (const tr of fr.truns) {
      for (const s of tr.samples) {
        if (s.dur >= 1 && s.dur < maxReasonableDur) {
          goodSampleDurs.push(s.dur);
          if (goodSampleDurs.length >= 200) break;
        }
      }
      if (goodSampleDurs.length >= 200) break;
    }
    if (goodSampleDurs.length >= 200) break;
  }
  goodSampleDurs.sort((a, b) => a - b);
  const globalMedianDur = goodSampleDurs.length
    ? goodSampleDurs[Math.floor(goodSampleDurs.length / 2)]
    : Math.max(1, Math.round(track.timescale / 30));

  for (let fi = 0; fi < frags.length; fi++) {
    const fr = frags[fi];
    const nextFr = frags[fi + 1];
    const flatSamples = [];
    for (const tr of fr.truns) {
      for (const s of tr.samples) flatSamples.push(s);
    }
    if (flatSamples.length === 0) continue;

    // 1. Repair any negative/overflowed (>= 0x80000000), huge, or zero sample durations
    const badIndices = [];
    for (let i = 0; i < flatSamples.length; i++) {
      const d = flatSamples[i].dur;
      if (d === 0 || d >= 0x80000000 || d > maxReasonableDur) {
        badIndices.push(i);
      }
    }

    if (badIndices.length > 0) {
      const fragGood = flatSamples
        .map((s) => s.dur)
        .filter((d) => d >= 1 && d < maxReasonableDur);
      const fragAvg = fragGood.length
        ? Math.max(1, Math.round(fragGood.reduce((a, b) => a + b, 0) / fragGood.length))
        : globalMedianDur;

      const hasExactFragSpan =
        fr.tfdt !== null &&
        nextFr &&
        nextFr.tfdt !== null &&
        nextFr.tfdt > fr.tfdt &&
        nextFr.tfdt - fr.tfdt < track.timescale * 60;

      for (const bi of badIndices) {
        if (hasExactFragSpan && badIndices.length === 1 && bi === flatSamples.length - 1) {
          let prevSum = 0;
          for (let j = 0; j < flatSamples.length - 1; j++) prevSum += flatSamples[j].dur;
          const rem = (nextFr.tfdt - fr.tfdt) - prevSum;
          if (rem >= 1) {
            flatSamples[bi].dur = rem;
          } else {
            // Borrow 1-2 ticks from previous normal sample so total fragment duration stays exact!
            const need = 1 - rem;
            flatSamples[bi].dur = 1;
            if (bi > 0 && flatSamples[bi - 1].dur > need + 1) {
              flatSamples[bi - 1].dur -= need;
            }
          }
        } else {
          flatSamples[bi].dur = fragAvg;
        }
        fixedCount++;
      }
    }

    // 2. If next fragment has valid tfdt and our cumulative sum differs slightly (drift > 2 ticks),
    //    gently absorb small positive gaps into the final sample of this fragment so A/V stays locked!
    if (fr.tfdt !== null && nextFr && nextFr.tfdt !== null) {
      const expectedSpan = nextFr.tfdt - fr.tfdt;
      if (expectedSpan > 0 && expectedSpan < track.timescale * 30) {
        let actualSum = 0;
        for (const s of flatSamples) actualSum += s.dur;
        const diff = expectedSpan - actualSum;
        const last = flatSamples[flatSamples.length - 1];
        if (diff > 0 && diff < track.timescale * 5) {
          last.dur += diff;
        } else if (diff < 0 && last.dur + diff >= 1) {
          last.dur += diff;
        }
      }
    }
  }

  let totalDuration = 0;
  for (const fr of frags) {
    for (const tr of fr.truns) {
      for (const s of tr.samples) totalDuration += s.dur;
    }
  }
  const firstTfdt = (frags[0].tfdt !== null && frags[0].tfdt >= 0 && frags[0].tfdt < track.timescale * 30)
    ? frags[0].tfdt
    : 0;

  return { fixedCount, totalDuration, firstTfdt };
}

function buildSttsBox(samples) {
  const runs = [];
  for (const s of samples) {
    if (runs.length && runs[runs.length - 1].dur === s.dur) {
      runs[runs.length - 1].count++;
    } else {
      runs.push({ count: 1, dur: s.dur });
    }
  }
  const payload = new Uint8Array(4 + runs.length * 8);
  const view = new DataView(payload.buffer);
  view.setUint32(0, runs.length, false);
  let off = 4;
  for (const r of runs) {
    view.setUint32(off, r.count, false);
    view.setUint32(off + 4, r.dur >>> 0, false);
    off += 8;
  }
  return makeFullBox('stts', 0, 0, [payload]);
}

function buildCttsBoxIfNeeded(samples) {
  let hasNonZero = false;
  let hasNegative = false;
  for (const s of samples) {
    if (s.cts !== 0) {
      hasNonZero = true;
      if (s.cts < 0) hasNegative = true;
    }
  }
  if (!hasNonZero) return null;

  const runs = [];
  for (const s of samples) {
    if (runs.length && runs[runs.length - 1].cts === s.cts) {
      runs[runs.length - 1].count++;
    } else {
      runs.push({ count: 1, cts: s.cts });
    }
  }
  const payload = new Uint8Array(4 + runs.length * 8);
  const view = new DataView(payload.buffer);
  view.setUint32(0, runs.length, false);
  let off = 4;
  for (const r of runs) {
    view.setUint32(off, r.count, false);
    if (hasNegative) view.setInt32(off + 4, r.cts, false);
    else view.setUint32(off + 4, r.cts >>> 0, false);
    off += 8;
  }
  return makeFullBox('ctts', hasNegative ? 1 : 0, 0, [payload]);
}

function buildStssBoxIfNeeded(samples, handler) {
  if (handler !== 'vide') return null;
  const syncIndices = [];
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].isSync) syncIndices.push(i + 1); // 1-based
  }
  // If every single frame is a keyframe (or none marked), omit stss (ISO standard: all sync)
  if (syncIndices.length === 0 || syncIndices.length === samples.length) return null;

  const payload = new Uint8Array(4 + syncIndices.length * 4);
  const view = new DataView(payload.buffer);
  view.setUint32(0, syncIndices.length, false);
  for (let i = 0; i < syncIndices.length; i++) {
    view.setUint32(4 + i * 4, syncIndices[i], false);
  }
  return makeFullBox('stss', 0, 0, [payload]);
}

function buildStscBox(chunks) {
  const entries = [];
  let prevCount = -1;
  for (let i = 0; i < chunks.length; i++) {
    const cnt = chunks[i].sampleCount;
    if (cnt !== prevCount) {
      entries.push({ firstChunk: i + 1, samplesPerChunk: cnt, sdi: 1 });
      prevCount = cnt;
    }
  }
  const payload = new Uint8Array(4 + entries.length * 12);
  const view = new DataView(payload.buffer);
  view.setUint32(0, entries.length, false);
  let off = 4;
  for (const e of entries) {
    view.setUint32(off, e.firstChunk, false);
    view.setUint32(off + 4, e.samplesPerChunk, false);
    view.setUint32(off + 8, e.sdi, false);
    off += 12;
  }
  return makeFullBox('stsc', 0, 0, [payload]);
}

function buildStszBox(samples) {
  const payload = new Uint8Array(8 + samples.length * 4);
  const view = new DataView(payload.buffer);
  view.setUint32(0, 0, false); // variable sample sizes
  view.setUint32(4, samples.length, false);
  for (let i = 0; i < samples.length; i++) {
    view.setUint32(8 + i * 4, samples[i].size >>> 0, false);
  }
  return makeFullBox('stsz', 0, 0, [payload]);
}

function buildChunkOffsetBox(offsets, useCo64) {
  if (useCo64) {
    const payload = new Uint8Array(4 + offsets.length * 8);
    const view = new DataView(payload.buffer);
    view.setUint32(0, offsets.length, false);
    for (let i = 0; i < offsets.length; i++) {
      const val = offsets[i];
      view.setUint32(4 + i * 8, Math.floor(val / 4294967296), false);
      view.setUint32(8 + i * 8, val >>> 0, false);
    }
    return makeFullBox('co64', 0, 0, [payload]);
  }
  const payload = new Uint8Array(4 + offsets.length * 4);
  const view = new DataView(payload.buffer);
  view.setUint32(0, offsets.length, false);
  for (let i = 0; i < offsets.length; i++) {
    view.setUint32(4 + i * 4, offsets[i] >>> 0, false);
  }
  return makeFullBox('stco', 0, 0, [payload]);
}

function buildEdtsBoxIfNeeded(delayMovieTicks, durationMovieTicks) {
  if (!delayMovieTicks || delayMovieTicks <= 0) return null;
  // Version 0 elst with 2 entries: empty delay edit + full track play edit
  const payload = new Uint8Array(4 + 24);
  const view = new DataView(payload.buffer);
  view.setUint32(0, 2, false);
  // Entry 1: empty edit (media_time = -1)
  view.setUint32(4, Math.min(0xffffffff, Math.round(delayMovieTicks)), false);
  view.setInt32(8, -1, false);
  view.setInt16(12, 1, false);
  view.setInt16(14, 0, false);
  // Entry 2: normal playback from media_time = 0
  view.setUint32(16, Math.min(0xffffffff, Math.round(durationMovieTicks)), false);
  view.setInt32(20, 0, false);
  view.setInt16(24, 1, false);
  view.setInt16(26, 0, false);
  return makeBox('edts', [makeFullBox('elst', 0, 0, [payload])]);
}

async function readBlobSlice(blob, start, end) {
  const ab = await blob.slice(start, end).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Remuxes a browser-recorded Fragmented MP4 Blob (ftyp + moov + [moof + mdat] × N)
 * into a 100% standard, Fast-Start, non-fragmented MP4 Blob compatible with
 * QuickTime Player, macOS Finder, iPad Photos, CapCut (剪映), and Premiere.
 *
 * Returns { blob, remuxed, fixedDurations, durationSec }
 */
export async function remuxFragmentedMp4Blob(inputBlob) {
  if (!inputBlob || inputBlob.size < 64) {
    return { blob: inputBlob, remuxed: false, fixedDurations: 0, durationSec: null };
  }

  try {
    const totalSize = inputBlob.size;
    let pos = 0;
    let moovRange = null;
    const moofRanges = [];
    const mdatRanges = [];

    // 1. Lightweight top-level scan (only reads 16-byte box headers!)
    while (pos + 8 <= totalSize) {
      const hdr = await readBlobSlice(inputBlob, pos, Math.min(totalSize, pos + 16));
      const view = new DataView(hdr.buffer, hdr.byteOffset, hdr.byteLength);
      let size = readU32(view, 0);
      const type = readType(hdr, 4);
      let hdrSize = 8;
      if (size === 1) {
        if (hdr.byteLength < 16) break;
        size = readU64(view, 8);
        hdrSize = 16;
      } else if (size === 0) {
        size = totalSize - pos;
      }
      if (size < hdrSize || pos + size > totalSize) break;

      if (type === 'moov' && !moovRange) {
        moovRange = { start: pos, end: pos + size };
      } else if (type === 'moof') {
        moofRanges.push({ start: pos, end: pos + size });
      } else if (type === 'mdat') {
        mdatRanges.push({ start: pos, payloadStart: pos + hdrSize, end: pos + size, payloadLen: size - hdrSize });
      }
      pos += size;
    }

    // Not a fragmented MP4 — return untouched
    if (!moovRange || moofRanges.length === 0 || mdatRanges.length === 0) {
      return { blob: inputBlob, remuxed: false, fixedDurations: 0, durationSec: null };
    }

    // 2. Parse moov & all moof metadata (tiny headers, ~few hundred KB total)
    const moovBytes = await readBlobSlice(inputBlob, moovRange.start, moovRange.end);
    const meta = parseTrackMetaFromMoov(moovBytes);
    const trackById = new Map(meta.tracks.map((tr) => [tr.trackId, tr]));

    for (let i = 0; i < moofRanges.length; i++) {
      const mr = moofRanges[i];
      const mb = await readBlobSlice(inputBlob, mr.start, mr.end);
      const nextMdat = mdatRanges.find((md) => md.start >= mr.end) || mdatRanges[i];
      parseMoofIntoTracks(mb, mr.start, i, trackById, nextMdat ? nextMdat.payloadStart : mr.start);
    }

    // 3. Build zero-copy mdat payload layout mapping old file offsets -> new mdat relative offsets
    let combinedMdatPayloadLen = 0;
    const mdatLayout = [];
    for (const md of mdatRanges) {
      if (md.payloadLen <= 0) continue;
      mdatLayout.push({
        origPayloadStart: md.payloadStart,
        origEnd: md.end,
        newRelOffset: combinedMdatPayloadLen,
        len: md.payloadLen,
      });
      combinedMdatPayloadLen += md.payloadLen;
    }

    const mapOldOffsetToMdatRel = (origOffset, byteLen) => {
      for (const seg of mdatLayout) {
        if (origOffset >= seg.origPayloadStart && origOffset + byteLen <= seg.origEnd) {
          return seg.newRelOffset + (origOffset - seg.origPayloadStart);
        }
      }
      return -1;
    };

    // 4. Sanitize sample durations & prepare per-track sample tables
    let totalFixedDurations = 0;
    let maxMovieDurationTicks = 0;
    const preparedTracks = [];

    // Find minimum valid starting time across tracks so we only add small relative A/V offset if needed
    const trackStats = [];
    for (const tr of meta.tracks) {
      const stats = sanitizeTrackFragments(tr);
      totalFixedDurations += stats.fixedCount;
      trackStats.push({ tr, stats });
    }

    const activeStats = trackStats.filter((x) => x.stats.totalDuration > 0);
    if (activeStats.length === 0) {
      return { blob: inputBlob, remuxed: false, fixedDurations: 0, durationSec: null };
    }

    const minStartSec = Math.min(...activeStats.map((x) => x.stats.firstTfdt / x.tr.timescale));

    for (const { tr, stats } of activeStats) {
      const allSamples = [];
      const chunks = [];

      for (const fr of tr.fragments) {
        for (const trun of fr.truns) {
          const relOff = mapOldOffsetToMdatRel(trun.srcFileOffset, trun.byteLength);
          if (relOff < 0) continue;
          chunks.push({ relOff, sampleCount: trun.samples.length });
          for (const s of trun.samples) allSamples.push(s);
        }
      }

      if (allSamples.length === 0 || chunks.length === 0) continue;

      const relDelaySec = Math.max(0, stats.firstTfdt / tr.timescale - minStartSec);
      const delayMovieTicks = relDelaySec > 0.002 ? Math.round(relDelaySec * meta.movieTimescale) : 0;
      const trackDurMovieTicks = Math.round((stats.totalDuration / tr.timescale) * meta.movieTimescale);
      const totalTrackMovieTicks = delayMovieTicks + trackDurMovieTicks;
      if (totalTrackMovieTicks > maxMovieDurationTicks) {
        maxMovieDurationTicks = totalTrackMovieTicks;
      }

      preparedTracks.push({
        tr,
        allSamples,
        chunks,
        totalMediaDuration: stats.totalDuration,
        delayMovieTicks,
        trackDurMovieTicks,
        totalTrackMovieTicks,
      });
    }

    if (preparedTracks.length === 0) {
      return { blob: inputBlob, remuxed: false, fixedDurations: 0, durationSec: null };
    }

    // 5. Assemble Fast-Start ftyp + moov + mdat header (2-pass to compute exact final mdat base offset)
    const ftypBytes = buildFtypBox();
    const useLargeMdat = combinedMdatPayloadLen + 8 > 0xffffffff;
    const mdatHeaderSize = useLargeMdat ? 16 : 8;
    const useCo64 = (combinedMdatPayloadLen + 16 * 1024 * 1024) > 0xffffffff;

    const buildMoovWithBase = (mdatPayloadBaseOffset) => {
      const mvhdPatched = patchDurationInFullBox(meta.mvhdRaw, 16, 24, maxMovieDurationTicks);
      const trakBoxes = [];

      for (const pt of preparedTracks) {
        const tkhdPatched = patchDurationInFullBox(pt.tr.tkhdRaw, 20, 28, pt.totalTrackMovieTicks);
        const mdhdPatched = patchDurationInFullBox(pt.tr.mdhdRaw, 16, 24, pt.totalMediaDuration);

        const stts = buildSttsBox(pt.allSamples);
        const ctts = buildCttsBoxIfNeeded(pt.allSamples);
        const stss = buildStssBoxIfNeeded(pt.allSamples, pt.tr.handler);
        const stsc = buildStscBox(pt.chunks);
        const stsz = buildStszBox(pt.allSamples);
        const absOffsets = pt.chunks.map((c) => mdatPayloadBaseOffset + c.relOff);
        const coBox = buildChunkOffsetBox(absOffsets, useCo64);

        const stblParts = [pt.tr.stsdRaw, stts];
        if (ctts) stblParts.push(ctts);
        if (stss) stblParts.push(stss);
        stblParts.push(stsc, stsz, coBox);

        const stbl = makeBox('stbl', stblParts);
        const minf = makeBox('minf', [...pt.tr.minfNonStbl, stbl]);
        const mdia = makeBox('mdia', [mdhdPatched, pt.tr.hdlrRaw, minf]);

        const edts = buildEdtsBoxIfNeeded(pt.delayMovieTicks, pt.trackDurMovieTicks);
        const trakParts = [tkhdPatched];
        if (edts) trakParts.push(edts);
        trakParts.push(mdia);

        trakBoxes.push(makeBox('trak', trakParts));
      }

      return makeBox('moov', [mvhdPatched, ...trakBoxes]);
    };

    // Pass 1: measure exact moov size
    const dummyMoov = buildMoovWithBase(0);
    const finalMdatPayloadStart = ftypBytes.byteLength + dummyMoov.byteLength + mdatHeaderSize;

    // Pass 2: build final moov with exact absolute chunk offsets!
    const finalMoov = buildMoovWithBase(finalMdatPayloadStart);

    // Build single mdat box header
    let mdatHeader;
    if (useLargeMdat) {
      mdatHeader = new Uint8Array(16);
      const mv = new DataView(mdatHeader.buffer);
      mv.setUint32(0, 1, false);
      mdatHeader[4] = 'm'.charCodeAt(0);
      mdatHeader[5] = 'd'.charCodeAt(0);
      mdatHeader[6] = 'a'.charCodeAt(0);
      mdatHeader[7] = 't'.charCodeAt(0);
      const totalMdat = combinedMdatPayloadLen + 16;
      mv.setUint32(8, Math.floor(totalMdat / 4294967296), false);
      mv.setUint32(12, totalMdat >>> 0, false);
    } else {
      mdatHeader = new Uint8Array(8);
      const mv = new DataView(mdatHeader.buffer);
      mv.setUint32(0, (combinedMdatPayloadLen + 8) >>> 0, false);
      mdatHeader[4] = 'm'.charCodeAt(0);
      mdatHeader[5] = 'd'.charCodeAt(0);
      mdatHeader[6] = 'a'.charCodeAt(0);
      mdatHeader[7] = 't'.charCodeAt(0);
    }

    // 6. Zero-copy Blob assembly!
    const blobParts = [ftypBytes, finalMoov, mdatHeader];
    for (const seg of mdatLayout) {
      blobParts.push(inputBlob.slice(seg.origPayloadStart, seg.origEnd));
    }
    const outBlob = new Blob(blobParts, { type: 'video/mp4' });
    const durationSec = maxMovieDurationTicks / meta.movieTimescale;

    return {
      blob: outBlob,
      remuxed: true,
      fixedDurations: totalFixedDurations,
      durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : null,
    };
  } catch (err) {
    console.warn('MP4 remux fallback (preserving raw recording):', err);
    return { blob: inputBlob, remuxed: false, fixedDurations: 0, durationSec: null };
  }
}
