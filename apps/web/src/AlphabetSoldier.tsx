import portrait from './assets/alphabet-soldier.webp'

export function AlphabetSoldier({ letter }: { letter: string }) {
  return <span className="alphabet-soldier" aria-hidden="true">
    <img src={portrait} alt="" width={25} height={38} />
    <b>{letter}</b>
  </span>
}
