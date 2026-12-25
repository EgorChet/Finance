/**
 * Which proxies may tell us the client's address (Express "trust proxy").
 *
 * Every proxy appends the address it was called from to X-Forwarded-For, and the client can put anything
 * in front of that. Express reads the list from the right and stops at the first address not listed here,
 * so what the client wrote itself is never reached. Listing the proxies, rather than counting hops, stays
 * right whether or not Cloudflare is in front of Render. Never use `true` here: it takes the leftmost
 * address, which anyone can forge.
 */
export const TRUSTED_PROXIES = [
  "loopback",
  "linklocal",
  "uniquelocal",
  // Cloudflare, in front of Render: https://www.cloudflare.com/ips/
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

/** One key per client: an IPv6 home gets a whole /64, so its addresses count as one. */
export function clientKey(ip: string | undefined): string {
  if (!ip) return "unknown";
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("%")[0]!.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups =
    tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
