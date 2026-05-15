import { useState, useEffect } from "react"
import { Link } from "@tanstack/react-router"
import { Menu, X } from "lucide-react"
import { Button } from "@/components/ui/button"

export function LandingNavbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener("scroll", onScroll)
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  return (
    <nav
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-200 ${
        scrolled ? "bg-white shadow-sm border-b border-gray-100" : "bg-white/80 backdrop-blur-md"
      }`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">
          <Link to="/" className="flex items-center gap-2">
            <img src="/logo.png" alt="ValphaSignet" className="h-7 w-7 rounded" />
            <span className="text-base font-semibold text-gray-900">ValphaSignet</span>
          </Link>

          <div className="hidden md:flex items-center gap-6">
            <a href="#features" className="text-sm text-gray-500 hover:text-gray-900 transition-colors">Features</a>
            <a href="#prices" className="text-sm text-gray-500 hover:text-gray-900 transition-colors">Prices</a>
            <Link to="/login">
              <span className="text-sm text-gray-500 hover:text-gray-900 transition-colors cursor-pointer">Sign In</span>
            </Link>
            <Link to="/signup">
              <Button className="bg-emerald-500 hover:bg-emerald-600 text-white text-sm h-9 px-4 rounded-lg">
                Get Started
              </Button>
            </Link>
          </div>

          <button
            className="md:hidden text-gray-500 hover:text-gray-900"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="md:hidden pb-4 space-y-2 border-t border-gray-100 pt-4">
            <a href="#features" onClick={() => setMobileOpen(false)} className="block text-sm text-gray-500 py-2">Features</a>
            <a href="#prices" onClick={() => setMobileOpen(false)} className="block text-sm text-gray-500 py-2">Prices</a>
            <Link to="/login" className="block text-sm text-gray-500 py-2">Sign In</Link>
            <Link to="/signup">
              <Button className="w-full bg-emerald-500 hover:bg-emerald-600 text-white mt-2">Get Started</Button>
            </Link>
          </div>
        )}
      </div>
    </nav>
  )
}
