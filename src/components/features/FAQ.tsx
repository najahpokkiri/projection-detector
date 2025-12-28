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
    question: 'What is a .prj file?',
    answer:
      'A .prj file is a projection file that accompanies Shapefiles. It contains the Well-Known Text (WKT) definition of the coordinate reference system (CRS) used by the spatial data. Without a .prj file, GIS software cannot properly display or analyze the shapefile location.',
  },
  {
    question: 'How does Projection Finder detect the projection?',
    answer:
      'Projection Finder analyzes the metadata embedded in your GIS files (like GeoTIFF GeoKeys or GeoJSON CRS properties). When metadata is missing, it examines the coordinate values and spatial extent to suggest the most likely projection (also called Coordinate Reference System or CRS) from thousands of known EPSG codes.',
  },
  {
    question: 'Is my data secure?',
    answer:
      'Yes, completely. Projection Finder runs 100% in your browser using client-side JavaScript. Your files are never uploaded to any server. All processing happens locally on your device, making it safe for sensitive or proprietary GIS data.',
  },
  {
    question: 'What file types are supported?',
    answer:
      'Projection Finder supports Shapefiles (as .zip archives), GeoTIFF, GeoJSON, and CSV files with coordinate columns. GeoPackage support is coming soon.',
  },
  {
    question: 'What is an EPSG code?',
    answer:
      'EPSG codes are unique identifiers for coordinate reference systems maintained by the EPSG Geodetic Parameter Dataset. For example, EPSG:4326 is WGS84 (GPS coordinates), and EPSG:3857 is Web Mercator (used by Google Maps). Projection Finder outputs the EPSG code so you can use it in QGIS, ArcGIS, PostGIS, and other GIS tools.',
  },
  {
    question: 'What is the difference between a projection and a CRS?',
    answer:
      'A Coordinate Reference System (CRS) defines how coordinates relate to locations on Earth. A projection is a method for converting 3D Earth coordinates to a 2D map. In practice, GIS professionals often use "projection" to mean CRS. Projection Finder detects the full CRS, including datum and projection parameters.',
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
                ? 'border-teal-200 ring-1 ring-teal-100'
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
                    ? 'text-teal-700'
                    : 'text-slate-800 group-hover:text-slate-900'
                )}
              >
                {item.question}
              </span>
              <svg
                className={clsx(
                  'h-5 w-5 flex-shrink-0 transition-all duration-200',
                  openIndex === index
                    ? 'rotate-180 text-teal-500'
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
            {openIndex === index && (
              <div className="border-t border-teal-100 bg-teal-50/30 px-5 py-4">
                <p className="text-sm leading-relaxed text-slate-600">{item.answer}</p>
              </div>
            )}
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
