import "./globals.css";
import { AuthProvider } from "@/components/client";
import { UIProvider } from "@/components/ui";

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://renthub.example"),
  title: "Rent Hub | Sydney rentals listed by landlords",
  description:
    "Rent Hub by Landlords & Tenants Direct. Sydney rentals listed straight from owners and agents. No agency fees.",
  openGraph: {
    title: "Rent Hub | Sydney rentals listed by landlords",
    description:
      "Sydney rentals listed straight from owners and agents. No agency fees, no middlemen.",
    images: ["/brand/rent-hub-cover-web.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Rent Hub | Sydney rentals listed by landlords",
    images: ["/brand/rent-hub-cover-web.jpg"],
  },
  icons: {
    icon: [
      { url: "/brand/renthub-favicon.svg", type: "image/svg+xml" },
      { url: "/brand/favicon-64.png", sizes: "64x64", type: "image/png" },
    ],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport = {
  themeColor: "#F6F5F2",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en-AU" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800;900&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans" suppressHydrationWarning>
        <AuthProvider>
          <UIProvider>{children}</UIProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
