export type World = {
  dispose(): void
  focus(room: string): void
  scale(amount: number): void
  update(tags: HTMLElement[], busy: boolean[], selected: number, motion: string): void
}
export function createOffice(element: HTMLElement, select: (index: number) => void): World
