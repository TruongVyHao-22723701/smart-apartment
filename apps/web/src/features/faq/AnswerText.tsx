/**
 * Document text is untrusted input: it is rendered as React text nodes only, never as HTML. The one piece of
 * Markdown understood is a heading line (`## Title`), shown bold without its marks; links and tags stay literal.
 */
export function AnswerText({ text }: { text: string }) {
  return (
    <div className="space-y-1 whitespace-pre-wrap break-words">
      {text.split('\n').map((line, i) => {
        const heading = /^#{1,6}\s+(.*)$/.exec(line);
        return heading ? (
          <p key={i} className="font-semibold">
            {heading[1]}
          </p>
        ) : (
          <p key={i}>{line || ' '}</p>
        );
      })}
    </div>
  );
}
