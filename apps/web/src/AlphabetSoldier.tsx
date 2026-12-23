import portrait from './assets/alphabet-soldier.webp'
import { signFont } from './signFont.ts'

export function AlphabetSoldier({ letter }: { letter: string }) {
  return <span className="alphabet-soldier" aria-hidden="true">
    <img src={portrait} alt="" width={25} height={38} />
    <b style={letter.length > 1 ? { fontSize: signFont(letter, 12, 16) } : undefined}>{letter}</b>
  </span>
}
