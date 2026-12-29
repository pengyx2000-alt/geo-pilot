import Link from "next/link";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand">
      <span className="brand-mark">航</span>
      <span>引航 GEO</span>
    </Link>
  );
}
