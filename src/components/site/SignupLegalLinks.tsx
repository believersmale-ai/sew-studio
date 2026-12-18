/** Open separately so reading either policy does not erase the form. */
export function SignupLegalLinks() {
  const className = "font-semibold text-[#800020] underline";
  return <p className="text-sm leading-6 text-[#5B414A]">Read our <a href="/privacy" target="_blank" rel="noopener noreferrer" className={className}>Privacy Policy</a> and <a href="/terms" target="_blank" rel="noopener noreferrer" className={className}>Terms of Use</a>.</p>;
}
