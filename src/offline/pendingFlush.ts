import type { EngineDeps } from '../engine/types';
import { processRiderNote, type RiderNoteResult } from '../engine/process';
import { listPendingNotes, removePendingNote } from './pendingNotes';

let flushing = false;

export async function flushPendingNotes(
  deps: EngineDeps,
  onResult?: (result: RiderNoteResult, riderId: string) => void,
): Promise<number> {
  if (flushing || deps.isOffline()) return 0;
  flushing = true;
  try {
    const notes = listPendingNotes();
    let count = 0;
    for (const note of notes) {
      try {
        const result = await processRiderNote(deps, {
          riderId: note.riderId,
          rawText: note.text,
          transcriptSource: note.transcriptSource,
          dedupeWindowMs: 30 * 60_000,
        });
        removePendingNote(note.id);
        count += 1;
        onResult?.(result, note.riderId);
      } catch {
        // Leave it queued for the next reconnect.
      }
    }
    return count;
  } finally {
    flushing = false;
  }
}
