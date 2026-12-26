import logoUrl from '../assets/logo.png'

export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <img
      src={logoUrl}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      className="shrink-0 select-none"
    />
  )
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[21px] font-bold tracking-[-0.01em]">Pabrik Cerita</span>
        <span className="mt-[3px] self-end text-[10.5px] font-medium text-muted">pabrik video AI</span>
      </span>
    </span>
  )
}
