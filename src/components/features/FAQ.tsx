/**
 * FAQ Component
 *
 * SEO-optimized FAQ section with Schema.org markup
 * Targets common search queries about projections and CRS
 */

import { useState } from 'react'
import { clsx } from 'clsx'

interface FAQItem {
  question: string
  answer: string
}

const faqItems: FAQItem[] = [
  {
    question: 'Why is my GIS data showing in the wrong location?',
    answer:
      'This usually means the coordinate reference system (CRS) is wrong or missing. Common causes: the .prj file has incorrect projection info, GeoJSON with projected coordinates mislabeled as WGS84, or software defaulting to the wrong CRS. Projection Finder helps you identify the correct CRS by analyzing coordinates and previewing on a map.',
  },
  {
    question: 'How do I verify if my .prj file is correct?',
    answer:
      'Upload your shapefile to Projection Finder. We extract the CRS from the .prj file and preview your data on a map. If features appear in the wrong location, the .prj is incorrect. You can then select the correct CRS from our suggestions and download a corrected .prj file.',
  },
  {
    question: 'What is a .prj file?',
    answer:
      'A .prj file is a projection file that accompanies Shapefiles. It contains the Well-Known Text (WKT) definition of the coordinate reference system (CRS). Problems occur when the .prj is missing, empty, or contains wrong projection info—all of which Projection Finder can help diagnose and fix.',
  },
  {
    question: 'How does Projection Finder detect the projection?',
    answer:
      'Projection Finder analyzes embedded metadata (GeoTIFF GeoKeys, .prj files, GeoJSON CRS). When metadata is missing or appears wrong, we analyze coordinate ranges and test transformations against known projections. You can verify results by previewing on a map before exporting.',
  },
  {
    question: 'My GeoJSON coordinates are in meters, not degrees. What happened?',
    answer:
      'Your GeoJSON likely contains projected coordinates (like UTM or State Plane) but is mislabeled or missing CRS info. Per the GeoJSON spec, coordinates should be WGS84, but many tools export projected data incorrectly. Projection Finder detects this and suggests the actual CRS based on coordinate patterns.',
  },
  {
    question: 'Is my data secure?',
    answer:
      'Detection and current local tools run in your browser by default. Projection Finder does not silently upload files. A native cloud operation, when available, is used only after you explicitly choose it and agree to its stated retention terms.',
  },
  {
    question: 'What file types are supported?',
    answer:
      'Projection Finder supports Shapefiles (as .zip archives), GeoTIFF, GeoJSON, CSV files with coordinate columns, and Excel spreadsheets (XLSX). GeoPackage support is coming soon.',
  },
  {
    question: 'What is an EPSG code?',
    answer:
      'EPSG codes are unique identifiers for coordinate reference systems maintained by the EPSG Geodetic Parameter Dataset. For example, EPSG:4326 is WGS84 (GPS coordinates), and EPSG:3857 is Web Mercator (used by Google Maps). Projection Finder outputs the EPSG code so you can use it in QGIS, ArcGIS, PostGIS, and other GIS tools.',
  },
  {
    question: 'What does FOUND vs GUESSED mean?',
    answer:
      'FOUND means we extracted the CRS from file metadata (like a .prj file or GeoTIFF GeoKeys)—this is deterministic. GUESSED means metadata was missing or appeared incorrect, so we inferred the likely CRS from coordinate analysis—you should verify on the map preview before using.',
  },
]

export function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  const toggleItem = (index: number) => {
    setOpenIndex(openIndex === index ? null : index)
  }

  return (
    <section className="mt-12" aria-labelledby="faq-heading">
      <h2
        id="faq-heading"
        className="font-display section-heading mx-auto mb-8 text-center text-xl tracking-tight text-slate-800"
      >
        Frequently Asked Questions
      </h2>
      <div className="mx-auto max-w-3xl space-y-3">
        {faqItems.map((item, index) => (
          <div
            key={index}
            className={clsx(
              'overflow-hidden rounded-lg border bg-white transition-all duration-200',
              openIndex === index
                ? 'border-blue-200 ring-1 ring-blue-100'
                : 'border-slate-200 hover:border-slate-300'
            )}
          >
            <button
              onClick={() => toggleItem(index)}
              className="group flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-slate-50"
              aria-expanded={openIndex === index}
            >
              <span
                className={clsx(
                  'font-medium transition-colors',
                  openIndex === index
                    ? 'text-blue-700'
                    : 'text-slate-800 group-hover:text-slate-900'
                )}
              >
                {item.question}
              </span>
              <svg
                className={clsx(
                  'h-5 w-5 flex-shrink-0 transition-all duration-200',
                  openIndex === index
                    ? 'rotate-180 text-blue-500'
                    : 'text-slate-400 group-hover:text-slate-500'
                )}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>
            <div
              className={clsx(
                'border-t border-blue-100 bg-blue-50/30 px-5 py-4',
                openIndex === index ? 'block' : 'hidden'
              )}
            >
              <p className="text-sm leading-relaxed text-slate-600">{item.answer}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Schema.org FAQ Markup for SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqItems.map((item) => ({
              '@type': 'Question',
              name: item.question,
              acceptedAnswer: {
                '@type': 'Answer',
                text: item.answer,
              },
            })),
          }),
        }}
      />
    </section>
  )
}
