#!/usr/bin/env python3
"""Bounded Classic TIFF/BigTIFF metadata admission for the fixed PF-600 path."""

import os
import struct
import sys

MAX_INPUT_BYTES = 256 * 1024 * 1024
MAX_AXIS = 32_768
MAX_PIXELS = 268_435_456
MAX_BANDS = 16
MAX_DECLARED_SAMPLE_BYTES = 512 * 1024 * 1024
MAX_IFD_ENTRIES = 4_096
TYPE_SIZES = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8}


def deny(code):
    raise ValueError(code)


def read_exact(handle, offset, size, file_size):
    if offset < 0 or size < 0 or offset + size > file_size:
        deny("PF600_TIFF_MALFORMED")
    handle.seek(offset)
    value = handle.read(size)
    if len(value) != size:
        deny("PF600_TIFF_MALFORMED")
    return value


def integer_values(raw, field_type, count, endian):
    formats = {1: "B", 3: "H", 4: "I", 6: "b", 8: "h", 9: "i", 16: "Q", 17: "q", 18: "Q"}
    if field_type not in formats or count < 1 or count > MAX_BANDS:
        deny("PF600_TIFF_METADATA_DENIED")
    try:
        return list(struct.unpack(endian + formats[field_type] * count, raw))
    except struct.error:
        deny("PF600_TIFF_MALFORMED")


def inspect(path):
    file_size = os.path.getsize(path)
    if file_size > MAX_INPUT_BYTES:
        deny("PF600_INPUT_BYTES_DENIED")
    if file_size < 8:
        deny("PF600_TIFF_MALFORMED")

    with open(path, "rb") as handle:
        header = read_exact(handle, 0, min(file_size, 16), file_size)
        if header[:2] == b"II":
            endian = "<"
        elif header[:2] == b"MM":
            endian = ">"
        else:
            deny("PF600_TIFF_MALFORMED")

        magic = struct.unpack(endian + "H", header[2:4])[0]
        if magic == 42:
            ifd_offset = struct.unpack(endian + "I", header[4:8])[0]
            count_size, entry_size, inline_size = 2, 12, 4
            count_format, offset_format = "H", "I"
        elif magic == 43:
            if len(header) < 16 or struct.unpack(endian + "HH", header[4:8]) != (8, 0):
                deny("PF600_TIFF_MALFORMED")
            ifd_offset = struct.unpack(endian + "Q", header[8:16])[0]
            count_size, entry_size, inline_size = 8, 20, 8
            count_format, offset_format = "Q", "Q"
        else:
            deny("PF600_TIFF_MALFORMED")

        entry_count = struct.unpack(
            endian + count_format,
            read_exact(handle, ifd_offset, count_size, file_size),
        )[0]
        if entry_count < 1 or entry_count > MAX_IFD_ENTRIES:
            deny("PF600_TIFF_METADATA_DENIED")

        facts = {}
        for index in range(entry_count):
            raw_entry = read_exact(
                handle,
                ifd_offset + count_size + index * entry_size,
                entry_size,
                file_size,
            )
            tag, field_type = struct.unpack(endian + "HH", raw_entry[:4])
            if tag not in (256, 257, 258, 277):
                continue
            if tag in facts:
                deny("PF600_TIFF_METADATA_DENIED")
            count_offset = 4
            value_offset = 8 if magic == 42 else 12
            count = struct.unpack(
                endian + ("I" if magic == 42 else "Q"),
                raw_entry[count_offset:value_offset],
            )[0]
            element_size = TYPE_SIZES.get(field_type)
            if element_size is None or count < 1 or count > MAX_BANDS:
                deny("PF600_TIFF_METADATA_DENIED")
            byte_count = element_size * count
            inline = raw_entry[value_offset:value_offset + inline_size]
            if byte_count <= inline_size:
                raw_value = inline[:byte_count]
            else:
                external_offset = struct.unpack(endian + offset_format, inline)[0]
                raw_value = read_exact(handle, external_offset, byte_count, file_size)
            facts[tag] = integer_values(raw_value, field_type, count, endian)

    if 256 not in facts or 257 not in facts or len(facts[256]) != 1 or len(facts[257]) != 1:
        deny("PF600_DIMENSIONS_DENIED")
    width, height = facts[256][0], facts[257][0]
    if width < 1 or height < 1 or width > MAX_AXIS or height > MAX_AXIS:
        deny("PF600_DIMENSIONS_DENIED")
    pixels = width * height
    if pixels > MAX_PIXELS:
        deny("PF600_DIMENSIONS_DENIED")

    bits = facts.get(258, [])
    samples_values = facts.get(277, [])
    if len(samples_values) > 1:
        deny("PF600_TIFF_METADATA_DENIED")
    samples = samples_values[0] if samples_values else len(bits)
    if samples < 1 or samples > MAX_BANDS:
        deny("PF600_BANDS_DENIED")
    if not bits:
        bits = [8]
    if len(bits) not in (1, samples) or any(bit < 1 or bit > 64 for bit in bits):
        deny("PF600_TIFF_METADATA_DENIED")
    bits_per_pixel = bits[0] * samples if len(bits) == 1 else sum(bits)
    declared_bytes = (pixels * bits_per_pixel + 7) // 8
    if declared_bytes > MAX_DECLARED_SAMPLE_BYTES:
        deny("PF600_DECLARED_SAMPLES_DENIED")


if __name__ == "__main__":
    try:
        if len(sys.argv) != 2:
            deny("PF600_ARGV_DENIED")
        inspect(sys.argv[1])
    except (OSError, ValueError) as error:
        message = str(error)
        print(message if message.startswith("PF600_") else "PF600_TIFF_MALFORMED", file=sys.stderr)
        sys.exit(64)
