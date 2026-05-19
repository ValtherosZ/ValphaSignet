import { Link } from "@tanstack/react-router"
import { motion } from "framer-motion"

export function LandingFooter() {
  return (
    <motion.footer
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, margin: "-50px" }}
      transition={{ duration: 0.5 }}
      className="bg-gray-900 py-12"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-10">
          <div>
            <div className="flex items-center gap-2 mb-4">
              <img src="/logo.png" alt="ValphaSignet" className="h-6 w-6 rounded" />
              <span className="text-sm font-semibold text-white">ValphaSignet</span>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed">
              Professional-grade trading dashboard for modern investors.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3">Product</h4>
            <ul className="space-y-2">
              <li><a href="#features" className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">Features</a></li>
              <li><a href="#prices" className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">Market Prices</a></li>
              <li><Link to="/dashboard" className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">Dashboard</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3">Company</h4>
            <ul className="space-y-2">
              <li><a href="#features" className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">About</a></li>
              <li><Link to="/signup" className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">Blog</Link></li>
              <li><Link to="/signup" className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">Careers</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3">Legal</h4>
            <ul className="space-y-2">
              <li><Link to="/signup" className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">Privacy Policy</Link></li>
              <li><Link to="/signup" className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">Terms of Service</Link></li>
              <li><Link to="/signup" className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">Disclaimer</Link></li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between pt-8 border-t border-gray-800 gap-4">
          <p className="text-xs text-gray-600">
            &copy; {new Date().getFullYear()} ValphaSignet. All rights reserved.
          </p>
          <div className="flex items-center gap-4">
            <a href="https://github.com/valtherosz-ui" target="_blank" rel="noopener noreferrer" className="text-gray-600 hover:text-white transition-colors cursor-pointer">
              <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>
            </a>
            <a href="#" className="text-gray-600 hover:text-white transition-colors cursor-pointer">
              <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
            </a>
          </div>
        </div>
      </div>
    </motion.footer>
  )
}
