/** The tab a key press moves to, or undefined when the key is not for tabs. The row wraps around. */
export function tabForKey<Tab>(key: string, tabs: readonly Tab[], current: Tab): Tab | undefined {
  const index = tabs.indexOf(current);
  switch (key) {
    case 'ArrowLeft': return tabs[(index - 1 + tabs.length) % tabs.length];
    case 'ArrowRight': return tabs[(index + 1) % tabs.length];
    case 'Home': return tabs[0];
    case 'End': return tabs[tabs.length - 1];
    default: return undefined;
  }
}
