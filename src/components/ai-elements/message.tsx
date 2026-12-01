import React, { useMemo } from 'react'
import { Streamdown, type Components } from 'streamdown'
import { cn } from '@/lib/utils'

export function Message({
  from,
  className,
  children,
}: {
  from: 'user' | 'assistant'
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      data-role={from}
      className={cn(
        'group flex w-full flex-col gap-2',
        from === 'user' ? 'items-end' : 'items-start',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function MessageContent({
  from,
  className,
  children,
}: {
  from: 'user' | 'assistant'
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'max-w-[90%] min-w-0 break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
        from === 'user'
          ? 'rounded-br-sm bg-espresso text-cream whitespace-pre-wrap'
          : 'rounded-bl-sm border border-border-warm bg-cream/75 text-espresso',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function MessageResponse({
  children,
  isAnimating = false,
  onInternalLinkClick,
  className,
}: {
  children: string
  isAnimating?: boolean
  onInternalLinkClick?: (href: string) => void
  className?: string
}) {
  const components = useMemo<Components>(
    () => ({
      p: ({ children: pChildren }) => (
        <p className="mb-2 last:mb-0 leading-relaxed">{pChildren}</p>
      ),
      ul: ({ children: ulChildren }) => (
        <ul className="mb-2 ml-4 list-disc space-y-1 last:mb-0 marker:text-rust/75">
          {ulChildren}
        </ul>
      ),
      ol: ({ children: olChildren }) => (
        <ol className="mb-2 ml-4 list-decimal space-y-1 last:mb-0 marker:font-semibold marker:text-espresso-soft">
          {olChildren}
        </ol>
      ),
      li: ({ children: liChildren }) => <li className="pl-0.5">{liChildren}</li>,
      strong: ({ children: sChildren }) => (
        <strong className="font-semibold text-espresso">{sChildren}</strong>
      ),
      em: ({ children: eChildren }) => <em className="italic">{eChildren}</em>,
      h1: ({ children: hChildren }) => (
        <h4 className="mb-1.5 mt-2 font-display text-base font-semibold text-espresso first:mt-0">
          {hChildren}
        </h4>
      ),
      h2: ({ children: hChildren }) => (
        <h4 className="mb-1.5 mt-2 font-display text-[15px] font-semibold text-espresso first:mt-0">
          {hChildren}
        </h4>
      ),
      h3: ({ children: hChildren }) => (
        <h5 className="mb-1 mt-2 text-sm font-semibold text-espresso first:mt-0">
          {hChildren}
        </h5>
      ),
      blockquote: ({ children: bChildren }) => (
        <blockquote className="my-2 border-l-2 border-rust/50 pl-3 text-espresso-soft italic">
          {bChildren}
        </blockquote>
      ),
      hr: () => <hr className="my-2.5 border-border-warm" />,
      a: ({ href, children: aChildren }) => {
        const safeHref = typeof href === 'string' && href ? href : '#'
        const isInternal = safeHref.startsWith('/')
        if (isInternal && onInternalLinkClick) {
          return (
            <a
              href={safeHref}
              onClick={(e) => {
                e.preventDefault()
                onInternalLinkClick(safeHref)
              }}
              className="font-semibold text-rust underline decoration-rust/40 underline-offset-2 transition hover:text-rust-dark hover:decoration-rust"
            >
              {aChildren}
            </a>
          )
        }
        return (
          <a
            href={safeHref}
            target={isInternal ? undefined : '_blank'}
            rel={isInternal ? undefined : 'noopener noreferrer'}
            className="font-semibold text-rust underline decoration-rust/40 underline-offset-2 transition hover:text-rust-dark hover:decoration-rust"
          >
            {aChildren}
          </a>
        )
      },
    }),
    [onInternalLinkClick],
  )

  return (
    <div
      className={cn(
        'min-w-0 break-words [&_code]:break-words [&_pre]:overflow-x-auto [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
        className,
      )}
    >
      <Streamdown
        isAnimating={isAnimating}
        mode={isAnimating ? 'streaming' : 'static'}
        linkSafety={{ enabled: false }}
        controls={{ table: false, code: false }}
        components={components}
      >
        {children}
      </Streamdown>
    </div>
  )
}
