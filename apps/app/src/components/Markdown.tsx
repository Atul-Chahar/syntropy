import { Fragment, type ReactNode } from 'react'

/** Tiny, safe markdown for the coach's answers: paragraphs, bullet and numbered lists, **bold**. */
function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <b key={i}>{part.slice(2, -2)}</b>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    )
}

const BULLET = /^\s*[-•*]\s+/
const NUMBER = /^\s*\d+[.)]\s+/

export function Markdown({ text }: { text: string }) {
  // A list may follow a sentence without a blank line between them.
  const blocks: { kind: 'p' | 'ul' | 'ol'; lines: string[] }[] = []
  for (const para of text.trim().split(/\n{2,}/)) {
    let fresh = true
    for (const l of para.split('\n').filter((x) => x.trim())) {
      const kind = BULLET.test(l) ? 'ul' : NUMBER.test(l) ? 'ol' : 'p'
      const last = blocks.at(-1)
      if (last && last.kind === kind && (!fresh || kind !== 'p')) last.lines.push(l)
      else blocks.push({ kind, lines: [l] })
      fresh = false
    }
  }
  return (
    <>
      {blocks.map((b, i) => {
        if (b.kind === 'p')
          return (
            <p key={i}>
              {b.lines.map((l, j) => (
                <Fragment key={j}>
                  {j ? <br /> : null}
                  {inline(l.replace(/^#+\s*/, ''))}
                </Fragment>
              ))}
            </p>
          )
        const List = b.kind
        return (
          <List key={i}>
            {b.lines.map((l, j) => (
              <li key={j}>{inline(l.replace(b.kind === 'ul' ? BULLET : NUMBER, ''))}</li>
            ))}
          </List>
        )
      })}
    </>
  )
}
