import { useMe } from './auth/useMe'

/**
 * One line at the bottom of a data page saying where the records came from.
 *
 * It is not decoration: demo mode keeps everything in memory, and a reader has
 * to know that before they trust a number on the screen.
 */
export function SourceNote({ path }: { path: string }) {
  const { mode } = useMe()
  const text =
    mode === 'live'
      ? `Reading ${path} from the database.`
      : mode === 'demo'
        ? `Demo mode: the API keeps these records in memory, so they reset when it restarts. Reading ${path}.`
        : `The API is not answering, so this screen shows the records built into the browser. Nothing you save here is kept until it runs.`
  return (
    <p className="tl-small tl-muted" style={{ marginTop: 12 }}>
      {text}
    </p>
  )
}
