import styles from './explorer.module.css'
export default function Loading() {
  return (
    <div className={styles.root}>
      <h1>Shot Explorer</h1>
      <p role="status">Loading match footage and shots…</p>
    </div>
  )
}
