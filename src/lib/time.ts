const TIME = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});

/** Node and browsers put different space characters before "pm", which React sees as a mismatch. */
export function timeOfDay(at: string | Date): string {
  return TIME.format(new Date(at)).replace(/\s/g, ' ');
}
