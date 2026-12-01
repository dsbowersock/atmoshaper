import type { Metadata, Viewport } from "next"
import { Inter } from "next/font/google"
import { headers } from "next/headers"
import { getAppSidebarData } from "@/components/sidebar/sidebar"
import { AppSidebarClient } from "@/components/sidebar/app-sidebar-client"
import { SidebarCalendarProvider } from "@/components/sidebar/sidebar-calendar-provider"
import { AccountShellBootstrapProvider } from "@/components/providers/account-shell-bootstrap-provider"
import { SettingsProvider } from "@/components/providers/settings-provider"
import { ServiceWorkerProvider } from "@/components/providers/service-worker-provider"
import { PwaInstallProvider } from "@/components/providers/pwa-install-provider"
import { TherapistSettingsProvider } from "@/components/providers/therapist-settings-provider"
import { MusicProvider } from "@/components/providers/music-provider"
import { LayoutWrapper } from "@/components/layout-wrapper"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { createPublicPageMetadata, createSeoJsonLd } from "@/lib/seo"
import { getBackgroundCommercePurchaseReadiness } from "@/lib/commerce/catalog"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity"
import "./globals.css"
import { NativeAppNavigation } from "@/components/native/native-app-navigation"
import { SquareCardDocumentBoundary } from "@/app/calendar/square-appointment-payment/card-document-boundary"

const inter = Inter({ subsets: ["latin"] })
const rootMetadata = createPublicPageMetadata("/")
delete rootMetadata.alternates

export const metadata: Metadata = {
  ...rootMetadata,
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: PUBLIC_PRODUCT_IDENTITY.name,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
}

export const viewport: Viewport = {
  themeColor: "#050505",
  width: "device-width",
  initialScale: 1,
}

/** Builds the shared shell; SidebarInset owns its main landmark so route wrappers stay neutral. */
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { user, navigation, accountBootstrap } = await getAppSidebarData()
  const seoJsonLd = createSeoJsonLd()
  const squareCardNonce = (await headers()).get("x-square-card-document-nonce") ?? undefined

  return (
    <html lang="en" className="dark h-full overflow-hidden" data-square-card-document={squareCardNonce ? "" : undefined}>
      <body className={`${inter.className} h-full bg-background overflow-hidden`}>
        <script
          type="application/ld+json"
          nonce={squareCardNonce}
          dangerouslySetInnerHTML={{ __html: JSON.stringify(seoJsonLd) }}
        />
        {squareCardNonce && <SquareCardDocumentBoundary />}
        <ServiceWorkerProvider />
        <NativeAppNavigation />
        <PwaInstallProvider>
          <AccountShellBootstrapProvider
            key={accountBootstrap.ownerKey ?? "anonymous"}
            initialBootstrap={accountBootstrap}
          >
            <SettingsProvider>
              <TherapistSettingsProvider>
                <MusicProvider>
                  <SidebarProvider className="h-[100dvh] min-h-0 overflow-hidden bg-background">
                    <SidebarCalendarProvider
                      ownerKey={accountBootstrap.ownerKey}
                      enabled={accountBootstrap.hasPracticeMembership}
                    >
                      <AppSidebarClient user={user} navigation={navigation} />
                      <SidebarInset className="min-h-0 overflow-hidden bg-transparent">
                        {/* SidebarInset owns the main landmark; this wrapper only constrains layout. */}
                        <div className="relative h-full min-w-0 overflow-hidden">
                          <LayoutWrapper
                            user={user}
                            navigation={navigation}
                            backgroundPurchasesAvailable={getBackgroundCommercePurchaseReadiness().ready}
                          >
                            {children}
                          </LayoutWrapper>
                        </div>
                      </SidebarInset>
                    </SidebarCalendarProvider>
                  </SidebarProvider>
                </MusicProvider>
              </TherapistSettingsProvider>
            </SettingsProvider>
          </AccountShellBootstrapProvider>
        </PwaInstallProvider>
      </body>
    </html>
  )
}
