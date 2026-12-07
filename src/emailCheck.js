const COMMON = ['gmail.com', 'yahoo.com', 'yahoo.in', 'yahoo.co.in', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'rediffmail.com', 'mac.com', 'me.com', 'fursday.in'];

export const isValidEmail = (email) => /^[^\s@]+@[^\s@.][^\s@]*\.[^\s@.]{2,}$/.test(email);

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

// A likely corrected address when the domain looks like a typo of a common one (gmail.comm, gmial.com), else null.
export function suggestEmail(email) {
  const at = email.lastIndexOf('@');
  if (at < 1) return null;
  const domain = email.slice(at + 1).toLowerCase();
  if (COMMON.includes(domain)) return null;
  const best = COMMON.map(d => ({ d, n: distance(domain, d) })).sort((x, y) => x.n - y.n)[0];
  return best && best.n <= 2 && domain.length > 4 ? email.slice(0, at + 1) + best.d : null;
}
