import NextLink from 'next/link'
import type { ComponentProps } from 'react'

/**
 * next/link without prefetching. Pages here are server-rendered and list
 * hundreds of links, so the default made one visit to /parks run the server
 * about 150 more times. Use this instead of next/link.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />
}
