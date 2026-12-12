import { reviewTextCss, reviewTextSegments, type ReviewTextStyle } from "@/domain/customer-reviews/text-style";
import styles from "./customer-reviews.module.css";

export function ReviewText({ text, style }: Readonly<{ text: string; style?: ReviewTextStyle }>) {
  const separator = /(?:[ \t]*\r?\n)+[ \t]*(?=From R&R Gallery:)/i.exec(text);
  const segments = style?.ranges?.length ? reviewTextSegments(text, style) : null;

  // Formatting offsets refer to the complete review, including the original line breaks.
  function renderRange(start: number, end: number) {
    if (!segments) return text.slice(start, end);
    let offset = 0;
    return segments.map((segment) => {
      const from = Math.max(start, offset);
      offset += segment.text.length;
      const to = Math.min(end, offset);
      return from < to ? <span key={from} style={reviewTextCss(segment.style)}>{text.slice(from, to)}</span> : null;
    });
  }

  if (!separator || !separator.index) return renderRange(0, text.length);
  return <>
    <span className={styles.customerMessage}>{renderRange(0, separator.index)}</span>
    <span hidden>{separator[0]}</span>
    <span className={styles.galleryReply}>{renderRange(separator.index + separator[0].length, text.length)}</span>
  </>;
}
