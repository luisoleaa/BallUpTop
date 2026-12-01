import { TAGS } from "@/lib/data";

export interface LogInput {
  rating: number;
  review: string;
  tags: string[];
  live: boolean;
}

// Guards the payload saveRatingAction (lib/actions/ratings.ts) writes into
// `ratings`. The UI already constrains both the rating range (components/ui/
// RatingSlider.tsx, 1.0-10.0) and the tag choices (lib/data.ts's TAGS), but a
// Server Action is directly callable with any payload, so it needs its own
// check rather than trusting the client.
export function validateLogInput(log: LogInput): string | null {
  if (!Number.isFinite(log.rating) || log.rating < 1 || log.rating > 10) {
    return "Rating must be a number from 1.0 to 10.0.";
  }
  if (!Array.isArray(log.tags) || log.tags.some((t) => !TAGS.includes(t))) {
    return "Invalid tag.";
  }
  return null;
}
