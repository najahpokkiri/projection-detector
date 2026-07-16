"""Private, bounded PF-203 inspection endpoint.  It has no public ingress."""
import hashlib, json, math, os, re, resource, shutil, signal, socket, struct, subprocess, sys, tempfile, time, unicodedata, zipfile, zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_INPUT_BYTES = 16 * 1024 * 1024
MAX_ARCHIVE_MEMBERS, MAX_ARCHIVE_PATH_BYTES = 128, 512
MAX_ARCHIVE_UNCOMPRESSED_BYTES, MAX_ARCHIVE_MEMBER_BYTES, MAX_ARCHIVE_EXPANSION_RATIO = 32 * 1024 * 1024, 16 * 1024 * 1024, 50
MAX_VECTOR_LAYERS, MAX_VECTOR_FEATURES = 16, 3000
MAX_GDAL_OUTPUT_BYTES, MAX_RASTER_DIMENSION, MAX_RASTER_PIXELS, MAX_RASTER_BANDS = 256 * 1024, 16_384, 100_000_000, 16
REQUEST_TIMEOUT_SECONDS, GDAL_ADDRESS_SPACE = 5, 192 * 1024 * 1024
ZIP_UTF8_FLAG, ZIP_DEFLATE_OPTION_FLAGS = 0x0800, 0x0006
ZIP_ENCRYPTION_FLAGS = 0x0001 | 0x0040 | 0x2000
STAGE_ROOT = os.environ.get("PF203_STAGE_ROOT", "/work")
TEST_MODE = os.environ.get("PF203_TEST_MODE") == "1"
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", re.I)
SHA256 = re.compile(r"^[a-f0-9]{64}$")
MIME_TO_DRIVER = {"application/geo+json": ("GeoJSON", ".geojson"), "application/zip": ("ESRI Shapefile", ".zip"), "image/tiff": ("GTiff", ".tif"), "image/geotiff": ("GTiff", ".tif")}
CODES = {"PF203_INVALID_REQUEST", "PF203_INPUT_TOO_LARGE", "PF203_CAPABILITY_DISABLED", "PF203_OBJECT_KEY_DENIED", "PF203_CONTAINER_UNAVAILABLE", "PF203_CONTAINER_PROTOCOL", "PF203_ARCHIVE_MALFORMED", "PF203_ARCHIVE_UNSAFE_PATH", "PF203_ARCHIVE_LINK", "PF203_ARCHIVE_ENCRYPTED", "PF203_ARCHIVE_NESTED", "PF203_ARCHIVE_EXPANSION_RATIO", "PF203_UNSUPPORTED_INPUT", "PF203_GDAL_REJECTED", "PF203_RESOURCE_LIMIT"}
PF204_CODES = {"PF204_INVALID_REQUEST", "PF204_CRS_UNCONFIRMED", "PF204_CRS_INVALID", "PF204_CRS_GRID_UNAVAILABLE", "PF204_DRIVER_DENIED", "PF204_RESOURCE_LIMIT", "PF204_EXECUTION_FAILED", "PF204_OUTPUT_INVALID"}
PF204_PROTOCOL, PF204_MAX_INPUT_BYTES, PF204_MAX_OUTPUT_BYTES, PF204_TIMEOUT_SECONDS = "pf-204-v1", 64 * 1024 * 1024, 96 * 1024 * 1024, 90
PF204_CRS = re.compile(r"^(?:EPSG:[1-9][0-9]{0,5}|OGC:CRS84)$")

class InspectionError(Exception):
    def __init__(self, code, test_stage=None): super().__init__(code); self.code = code if code in CODES else "PF203_CONTAINER_PROTOCOL"; self.test_stage = test_stage if TEST_MODE else None
def failure(code): return {"ok": False, "code": code if code in CODES else "PF203_CONTAINER_PROTOCOL"}
class ExecutionError(Exception):
    def __init__(self, code): super().__init__(code); self.code = code if code in PF204_CODES else "PF204_EXECUTION_FAILED"
def finite(value): return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
def require_uuid(value): return isinstance(value, str) and UUID.fullmatch(value) is not None
def remaining(deadline):
    value = deadline - time.monotonic()
    if value <= 0: raise InspectionError("PF203_RESOURCE_LIMIT")
    return value
def one_header(headers, name):
    values = headers.get_all(name)
    if values is None or len(values) != 1 or not values[0] or "," in values[0]: raise InspectionError("PF203_INVALID_REQUEST")
    return values[0]
def parse_headers(headers):
    if headers.get_all("Transfer-Encoding") is not None: raise InspectionError("PF203_INVALID_REQUEST")
    if one_header(headers, "Content-Type") != "application/octet-stream": raise InspectionError("PF203_INVALID_REQUEST")
    job_id = one_header(headers, "x-pf203-job-id"); artifact_id = one_header(headers, "x-pf203-artifact-id")
    mime_type = one_header(headers, "x-pf203-mime-type"); sha256 = one_header(headers, "x-pf203-sha256")
    requested_driver = one_header(headers, "x-pf203-driver"); byte_text = one_header(headers, "x-pf203-bytes")
    content_length = one_header(headers, "Content-Length")
    if not require_uuid(job_id) or not require_uuid(artifact_id) or SHA256.fullmatch(sha256) is None or not byte_text.isdigit() or not content_length.isdigit(): raise InspectionError("PF203_INVALID_REQUEST")
    byte_count = int(byte_text)
    if byte_count < 1 or int(content_length) != byte_count: raise InspectionError("PF203_INVALID_REQUEST")
    if byte_count > MAX_INPUT_BYTES: raise InspectionError("PF203_INPUT_TOO_LARGE")
    driver = MIME_TO_DRIVER.get(mime_type)
    if driver is None or requested_driver != driver[0]: raise InspectionError("PF203_CAPABILITY_DISABLED")
    return {"jobId": job_id, "artifactId": artifact_id, "mimeType": mime_type, "bytes": byte_count, "sha256": sha256, "driver": driver[0], "suffix": driver[1]}
def stage_body(request, metadata, workdir, deadline):
    path = os.path.join(workdir, "input" + metadata["suffix"]); fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600)
    digest, left = hashlib.sha256(), metadata["bytes"]
    try:
        while left:
            request.connection.settimeout(remaining(deadline)); chunk = request.rfile.read(min(65536, left))
            if not chunk: raise InspectionError("PF203_INVALID_REQUEST")
            digest.update(chunk); view = memoryview(chunk)
            while view:
                wrote = os.write(fd, view)
                if wrote <= 0: raise InspectionError("PF203_RESOURCE_LIMIT")
                view = view[wrote:]
            left -= len(chunk)
        request.connection.setblocking(False)
        try: extra = bool(request.rfile.peek(1))
        except (BlockingIOError, socket.error): extra = False
        finally: request.connection.setblocking(True)
        if extra or digest.hexdigest() != metadata["sha256"]: raise InspectionError("PF203_INVALID_REQUEST")
    finally: os.close(fd)
    return path

def helper_limits():
    resource.setrlimit(resource.RLIMIT_CPU, (2, 2)); resource.setrlimit(resource.RLIMIT_AS, (160 * 1024 * 1024, 160 * 1024 * 1024)); resource.setrlimit(resource.RLIMIT_FSIZE, (4096, 4096))
def geojson_helper(path):
    try:
        with open(path, "r", encoding="utf-8") as source: value = json.load(source, parse_constant=lambda _x: (_ for _ in ()).throw(ValueError()))
        if not isinstance(value, dict): raise ValueError()
        root_type = value.get("type")
        geometry_types = {"Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon", "GeometryCollection"}
        if root_type in geometry_types:
            features, geometries = [value], [value]
        else:
            features = value.get("features", []) if root_type == "FeatureCollection" else [value]
            if not isinstance(features, list): raise ValueError()
            geometries = []
            for feature in features:
                if not isinstance(feature, dict) or feature.get("type") != "Feature": raise ValueError()
                geometries.append(feature.get("geometry"))
        if len(features) > MAX_VECTOR_FEATURES: raise ValueError()
        count, nodes, seen = 0, 0, set()
        stack = [(geometry, 0, "geometry") for geometry in geometries]
        while stack:
            item, level, kind = stack.pop(); nodes += 1
            if level > 128 or nodes > 100_000: raise ValueError()
            if item is None and kind == "geometry": continue
            marker = id(item)
            if isinstance(item, (dict, list)):
                if marker in seen: raise ValueError()
                seen.add(marker)
            if kind == "geometry":
                if not isinstance(item, dict): raise ValueError()
                geometry_type = item.get("type")
                if geometry_type == "GeometryCollection":
                    children = item.get("geometries")
                    if not isinstance(children, list): raise ValueError()
                    stack.extend((child, level + 1, "geometry") for child in children)
                elif geometry_type in {"Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon"}:
                    if "coordinates" not in item: raise ValueError()
                    stack.append((item["coordinates"], level + 1, "coordinates"))
                else: raise ValueError()
            elif isinstance(item, list):
                if item and all(finite(x) for x in item):
                    if len(item) < 2: raise ValueError()
                    count += 1
                else:
                    stack.extend((child, level + 1, "coordinates") for child in item)
            else: raise ValueError()
        print(json.dumps({"features": len(features), "coordinates": count, "legacyCrs": isinstance(value.get("crs"), dict)}, separators=(",", ":")))
    except Exception: sys.exit(2)
def geojson_summary(path, deadline):
    try:
        result = subprocess.run([sys.executable, os.path.abspath(__file__), "--geojson-helper", path], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=remaining(deadline), check=False, preexec_fn=helper_limits, start_new_session=True)
        if result.returncode or len(result.stdout) > 1024: raise ValueError()
        value = json.loads(result.stdout)
        if not isinstance(value, dict) or not isinstance(value.get("features"), int) or not isinstance(value.get("coordinates"), int) or not isinstance(value.get("legacyCrs"), bool): raise ValueError()
        return value
    except (OSError, subprocess.SubprocessError, ValueError, json.JSONDecodeError): raise InspectionError("PF203_GDAL_REJECTED")

def parse_zip_extra(extra, location):
    """Return the tiny, non-semantic ZIP extra-field subset we admit.

    Extra fields are parser inputs, not inert metadata.  In particular,
    0x7075/0x6375 can replace a raw filename/comment in downstream ZIP tools.
    The licensed Shapefile archive and the explicit-directory positive archive
    require only Extended Timestamp and Info-ZIP UID/GID; everything else,
    including ZIP64 and all unknown/reserved fields, is rejected.
    """
    cursor = 0
    fields, seen = [], set()
    while cursor < len(extra):
        if cursor + 4 > len(extra): raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_extra")
        tag, length = struct.unpack_from("<HH", extra, cursor); cursor += 4
        if cursor + length > len(extra) or tag in seen: raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_extra")
        seen.add(tag)
        value = extra[cursor:cursor + length]
        if tag == 0x5455:
            if not value or value[0] & ~0x07: raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_extra")
            flags, position = value[0], 1
            # The central-directory representation has only mtime; local
            # records may additionally contain atime and ctime in flag order.
            admitted = flags & 1 if location == "central" else flags
            for bit in (1, 2, 4):
                if admitted & bit:
                    if position + 4 > len(value): raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_extra")
                    if bit == 1: mtime = struct.unpack_from("<L", value, position)[0]
                    position += 4
            if position != len(value): raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_extra")
            fields.append((tag, "extended-timestamp", bool(flags & 1), mtime if flags & 1 else None))
        elif tag == 0x7875:
            # The admitted Info-ZIP New Unix field is exactly v1 with fixed
            # 32-bit little-endian UID/GID values, the only representation in
            # the licensed positive archive.  This field cannot carry mode,
            # type, link, path, comment, compression, or encryption semantics.
            if len(value) != 11 or value[0] != 1 or value[1] != 4 or value[6] != 4:
                raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_extra")
            fields.append((tag, "unix-uid-gid-v1", struct.unpack_from("<L", value, 2)[0], struct.unpack_from("<L", value, 7)[0]))
        else:
            # This covers ZIP64 (0x0001), Unicode Path (0x7075), Unicode
            # Comment (0x6375), legacy Unix mode/type/link fields, and every
            # unapproved/reserved parser-override field.
            raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_extra")
        cursor += length
    return tuple(fields)
def validate_zip_version_needed(needed, method):
    # The positive corpus establishes ZIP 1.0/2.0 stored and ZIP 2.0 deflated
    # as the entire non-ZIP64 subset needed by the admitted archives.
    if (method == 0 and needed not in (10, 20)) or (method == 8 and needed != 20):
        raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_version_needed")
def canonical_name(raw, directory=False):
    if len(raw) > MAX_ARCHIVE_PATH_BYTES: raise InspectionError("PF203_ARCHIVE_UNSAFE_PATH")
    try: name = unicodedata.normalize("NFC", raw.decode("utf-8")).replace("\\", "/")
    except UnicodeDecodeError: raise InspectionError("PF203_ARCHIVE_UNSAFE_PATH")
    if directory:
        if not name.endswith("/"): raise InspectionError("PF203_ARCHIVE_UNSAFE_PATH")
        name = name[:-1]
    elif name.endswith("/"):
        raise InspectionError("PF203_ARCHIVE_UNSAFE_PATH")
    parts = name.split("/")
    if not name or "\x00" in name or name.startswith("/") or ":" in name or any(x in ("", ".", "..") for x in parts): raise InspectionError("PF203_ARCHIVE_UNSAFE_PATH")
    return name
def validate_zip_flags(flags, method, raw_name):
    allowed = ZIP_UTF8_FLAG | (ZIP_DEFLATE_OPTION_FLAGS if method == 8 else 0)
    unsupported = flags & ~allowed
    if unsupported & ZIP_ENCRYPTION_FLAGS: raise InspectionError("PF203_ARCHIVE_ENCRYPTED")
    if unsupported: raise InspectionError("PF203_ARCHIVE_MALFORMED")
    # Without language-encoding bit 11, bytes >= 0x80 have legacy code-page
    # semantics rather than an unambiguous UTF-8 name.  The safe subset admits
    # ASCII or explicitly flagged, strictly decoded UTF-8 only.
    if not flags & ZIP_UTF8_FLAG and any(byte >= 0x80 for byte in raw_name): raise InspectionError("PF203_ARCHIVE_UNSAFE_PATH")
def validate_zip_external_attributes(made_by, unix_type, dos_directory, is_directory):
    unix_creator = made_by == 3
    if unix_type not in (0, 0o040000, 0o100000): raise InspectionError("PF203_ARCHIVE_LINK")
    if is_directory:
        # Slash naming, creator metadata, and both applicable attribute views
        # must agree that this empty member is a directory.
        if not dos_directory or (unix_creator and unix_type != 0o040000) or (not unix_creator and unix_type != 0):
            raise InspectionError("PF203_ARCHIVE_MALFORMED")
        return
    if dos_directory or unix_type == 0o040000: raise InspectionError("PF203_ARCHIVE_MALFORMED")
    if unix_creator and unix_type != 0o100000: raise InspectionError("PF203_ARCHIVE_LINK")
    if not unix_creator and unix_type != 0: raise InspectionError("PF203_ARCHIVE_LINK")
class NestedArchiveScanner:
    signatures = (b"PK\x03\x04", b"PK\x05\x06", b"\x1f\x8b", b"7z\xbc\xaf\x27\x1c", b"Rar!")
    def __init__(self): self.tail = b""
    def feed(self, data):
        window = self.tail + data
        if any(signature in window for signature in self.signatures): raise InspectionError("PF203_ARCHIVE_NESTED")
        # Reject every TAR marker, even a decoy: TAR is not an admitted member type.
        if b"ustar" in window: raise InspectionError("PF203_ARCHIVE_NESTED")
        longest = max(max(len(signature) for signature in self.signatures), len(b"ustar"))
        self.tail = window[-(longest - 1):]
def verify_zip_member(archive, start, compressed, declared, method, crc, deadline):
    archive.seek(start); left, actual, checksum = compressed, 0, 0; scanner = NestedArchiveScanner(); inflater = zlib.decompressobj(-15) if method == 8 else None
    while left:
        chunk = archive.read(min(65536, left)); left -= len(chunk)
        if not chunk: raise InspectionError("PF203_ARCHIVE_MALFORMED")
        try:
            pending = chunk
            while pending:
                data = pending if method == 0 else inflater.decompress(pending, min(65536, MAX_ARCHIVE_MEMBER_BYTES - actual + 1))
                pending = b"" if method == 0 else inflater.unconsumed_tail
                actual += len(data); checksum = zlib.crc32(data, checksum); scanner.feed(data)
                if actual > MAX_ARCHIVE_MEMBER_BYTES or actual > MAX_ARCHIVE_UNCOMPRESSED_BYTES or (compressed and actual > compressed * MAX_ARCHIVE_EXPANSION_RATIO): raise InspectionError("PF203_ARCHIVE_EXPANSION_RATIO")
        except zlib.error: raise InspectionError("PF203_ARCHIVE_MALFORMED")
        remaining(deadline)
    if method == 8 and (not inflater.eof or inflater.unused_data or inflater.unconsumed_tail): raise InspectionError("PF203_ARCHIVE_MALFORMED")
    if actual != declared or (checksum & 0xffffffff) != crc: raise InspectionError("PF203_ARCHIVE_MALFORMED")
    return actual
def safe_zip_entries(path, deadline):
    size = os.path.getsize(path)
    if size < 22: raise InspectionError("PF203_ARCHIVE_MALFORMED")
    with open(path, "rb") as archive:
        tail_start = max(0, size - 65557); archive.seek(tail_start); tail = archive.read(); at = tail.rfind(b"PK\x05\x06")
        if at < 0 or at + 22 > len(tail): raise InspectionError("PF203_ARCHIVE_MALFORMED")
        _, disk, cdisk, n_disk, count, central_size, central_offset, comment = struct.unpack_from("<4s4H2LH", tail, at)
        if disk or cdisk or n_disk != count or comment or at + 22 != len(tail) or count in (0, 0xffff) or count > MAX_ARCHIVE_MEMBERS or central_size == 0xffffffff or central_offset == 0xffffffff or central_offset + central_size != tail_start + at: raise InspectionError("PF203_ARCHIVE_MALFORMED")
        archive.seek(central_offset); left, members, keys = central_size, [], set()
        for _ in range(count):
            fixed = archive.read(46); left -= len(fixed)
            if len(fixed) != 46 or fixed[:4] != b"PK\x01\x02": raise InspectionError("PF203_ARCHIVE_MALFORMED")
            needed, flags, method, mtime, mdate = struct.unpack_from("<5H", fixed, 6); crc, compressed, declared = struct.unpack_from("<LLL", fixed, 16); name_len, extra_len, comment_len = struct.unpack_from("<HHH", fixed, 28); disk_start = struct.unpack_from("<H", fixed, 34)[0]; external = struct.unpack_from("<L", fixed, 38)[0]; local_offset = struct.unpack_from("<L", fixed, 42)[0]
            variable = archive.read(name_len + extra_len + comment_len); left -= len(variable)
            if len(variable) != name_len + extra_len + comment_len or left < 0 or comment_len or disk_start: raise InspectionError("PF203_ARCHIVE_MALFORMED")
            raw, extra = variable[:name_len], variable[name_len:name_len + extra_len]; central_extra = parse_zip_extra(extra, "central")
            validate_zip_flags(flags, method, raw)
            validate_zip_version_needed(needed, method)
            is_directory = raw.endswith(b"/"); name = canonical_name(raw, is_directory); key = name.casefold()
            if key.endswith((".zip", ".tar", ".tgz", ".gz", ".7z", ".rar")): raise InspectionError("PF203_ARCHIVE_NESTED")
            made_by, unix_type, dos_directory = fixed[5], (external >> 16) & 0o170000, bool(external & 0x10)
            if key in keys: raise InspectionError("PF203_ARCHIVE_MALFORMED")
            keys.add(key)
            if flags & 8 or method not in (0, 8) or declared > MAX_ARCHIVE_MEMBER_BYTES or (compressed == 0 and declared) or (compressed and declared > compressed * MAX_ARCHIVE_EXPANSION_RATIO): raise InspectionError("PF203_ARCHIVE_EXPANSION_RATIO" if declared > MAX_ARCHIVE_MEMBER_BYTES or (compressed and declared > compressed * MAX_ARCHIVE_EXPANSION_RATIO) else "PF203_ARCHIVE_MALFORMED")
            if is_directory and (crc or compressed or declared): raise InspectionError("PF203_ARCHIVE_MALFORMED")
            validate_zip_external_attributes(made_by, unix_type, dos_directory, is_directory)
            if local_offset + 30 > central_offset: raise InspectionError("PF203_ARCHIVE_MALFORMED")
            position = archive.tell(); archive.seek(local_offset); local = archive.read(30)
            if len(local) != 30 or local[:4] != b"PK\x03\x04": raise InspectionError("PF203_ARCHIVE_MALFORMED")
            lneeded, lflags, lmethod, lmtime, lmdate = struct.unpack_from("<5H", local, 4); lcrc, lcompressed, ldeclared = struct.unpack_from("<LLL", local, 14); ln, le = struct.unpack_from("<HH", local, 26); lv = archive.read(ln + le); start = local_offset + 30 + ln + le; end = start + compressed
            local_extra = parse_zip_extra(lv[ln:], "local") if len(lv) == ln + le else ()
            if len(lv) != ln + le or raw != lv[:ln] or (needed, flags, method, mtime, mdate, crc, compressed, declared, central_extra) != (lneeded, lflags, lmethod, lmtime, lmdate, lcrc, lcompressed, ldeclared, local_extra) or end > central_offset: raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_local_central")
            members.append({"name": name, "key": key, "directory": is_directory, "local": local_offset, "start": start, "end": end, "compressed": compressed, "declared": declared, "method": method, "crc": crc}); archive.seek(position)
        ordered = sorted(members, key=lambda x: x["local"])
        if left or not ordered or ordered[0]["local"] != 0: raise InspectionError("PF203_ARCHIVE_MALFORMED")
        for earlier, later in zip(ordered, ordered[1:]):
            if earlier["end"] > later["local"]: raise InspectionError("PF203_ARCHIVE_MALFORMED", "zip_interval_overlap")
            if earlier["end"] != later["local"]: raise InspectionError("PF203_ARCHIVE_MALFORMED")
        if ordered[-1]["end"] != central_offset: raise InspectionError("PF203_ARCHIVE_MALFORMED")
        total = 0
        for member in members:
            total += verify_zip_member(archive, member["start"], member["compressed"], member["declared"], member["method"], member["crc"], deadline)
            if total > MAX_ARCHIVE_UNCOMPRESSED_BYTES: raise InspectionError("PF203_RESOURCE_LIMIT")
        return members
def shapefile_member(entries):
    entries = [entry for entry in entries if not entry["directory"]]
    allowed = {".shp", ".shx", ".dbf", ".prj", ".cpg", ".txt", ".html", ".xml"}
    if any(os.path.splitext(x["key"])[1] not in allowed for x in entries): raise InspectionError("PF203_UNSUPPORTED_INPUT")
    shapes = [x for x in entries if x["key"].endswith(".shp")]
    if len(shapes) != 1: raise InspectionError("PF203_UNSUPPORTED_INPUT")
    base, keys = shapes[0]["key"][:-4], {x["key"] for x in entries}
    if not {base + ".shx", base + ".dbf"}.issubset(keys) or any(os.path.splitext(x["key"])[0] != base for x in entries if os.path.splitext(x["key"])[1] in {".shp", ".shx", ".dbf", ".prj", ".cpg"}): raise InspectionError("PF203_UNSUPPORTED_INPUT")
    return shapes[0]["name"]

def gdal_limits():
    resource.setrlimit(resource.RLIMIT_CPU, (REQUEST_TIMEOUT_SECONDS + 1, REQUEST_TIMEOUT_SECONDS + 1)); resource.setrlimit(resource.RLIMIT_AS, (GDAL_ADDRESS_SPACE, GDAL_ADDRESS_SPACE)); resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_GDAL_OUTPUT_BYTES, MAX_GDAL_OUTPUT_BYTES))
def test_gdal_mode(path):
    if not TEST_MODE: return None
    try:
        with open(path, "rb") as source: value = source.read(MAX_INPUT_BYTES)
    except OSError: return None
    for mode in (b"PF203_TEST_DELAY", b"PF203_TEST_ALLOCATE"):
        if mode in value: return mode.decode().removeprefix("PF203_TEST_").lower()
    return None
def test_gdal_helper(mode):
    if mode == "delay":
        subprocess.Popen([sys.executable, os.path.abspath(__file__), "--pf203-test-child"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(60)
    if mode == "allocate":
        try: bytearray(GDAL_ADDRESS_SPACE + 1)
        except MemoryError: sys.exit(42)
    sys.exit(1)
def run_gdal(argv, workdir, name, deadline):
    output = os.path.join(workdir, name + ".json")
    process, mode = None, test_gdal_mode(argv[-1]) if name == "raster" else None
    try:
        with open(output, "xb") as sink:
            if mode: argv = [sys.executable, os.path.abspath(__file__), "--pf203-test-gdal", mode]
            process = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=sink, stderr=subprocess.DEVNULL, preexec_fn=gdal_limits, start_new_session=True)
            process.wait(timeout=remaining(deadline))
        if mode == "allocate" and process.returncode == 42: raise InspectionError("PF203_RESOURCE_LIMIT")
        if process.returncode or os.path.getsize(output) > MAX_GDAL_OUTPUT_BYTES: raise InspectionError("PF203_GDAL_REJECTED")
        with open(output, "r", encoding="utf-8") as source: return json.load(source)
    except subprocess.TimeoutExpired: raise InspectionError("PF203_RESOURCE_LIMIT")
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError): raise InspectionError("PF203_GDAL_REJECTED")
    finally:
        if process and process.poll() is None:
            try: os.killpg(process.pid, signal.SIGTERM); process.wait(timeout=.2)
            except (OSError, subprocess.SubprocessError):
                try: os.killpg(process.pid, signal.SIGKILL)
                except OSError: pass
def crs_result(coordinate_system, stored_axis=None, legacy=False):
    cs = coordinate_system if isinstance(coordinate_system, dict) else {}; projection = cs.get("projjson") if isinstance(cs.get("projjson"), dict) else {}; identifier = projection.get("id") if isinstance(projection.get("id"), dict) else {}; authority, code = identifier.get("authority"), identifier.get("code")
    axis = "unknown" if legacy else (stored_axis or "unknown")
    if legacy: return {"status": "ambiguous", "authority": None, "confidence": 0, "axisOrder": "unknown", "evidence": ["Legacy GeoJSON CRS metadata can make stored coordinate order ambiguous."], "candidates": [], "requiresConfirmation": True}
    if isinstance(authority, str) and isinstance(code, (str, int)) and re.fullmatch(r"[A-Z0-9_]+", authority):
        value = f"{authority}:{code}"; return {"status": "known", "authority": value, "confidence": 1, "axisOrder": axis, "evidence": ["GDAL PROJJSON supplied an authority; stored coordinate order is assessed separately."], "candidates": [{"authority": value, "score": 1, "evidence": ["Exact GDAL/PROJJSON authority identifier."]}], "requiresConfirmation": True}
    wkt = cs.get("wkt"); matches = re.findall(r'ID\["([A-Z0-9_]+)",([A-Za-z0-9._-]+)\]', wkt) if isinstance(wkt, str) else []
    if matches:
        value = f"{matches[-1][0]}:{matches[-1][1]}"; return {"status": "candidate", "authority": value, "confidence": .5, "axisOrder": axis, "evidence": ["WKT authority token is not a conclusive CRS identity."], "candidates": [{"authority": value, "score": .5, "evidence": ["WKT identifier only."]}], "requiresConfirmation": True}
    return {"status": "unknown", "authority": None, "confidence": 0, "axisOrder": axis, "evidence": ["GDAL reported no authority-backed CRS."], "candidates": [], "requiresConfirmation": True}
def extent_from(v): return [float(x) for x in v] if isinstance(v, list) and len(v) == 4 and all(finite(x) for x in v) else None
def sql_identifier(name):
    if not isinstance(name, str) or len(name) > 256 or "\x00" in name: raise InspectionError("PF203_GDAL_REJECTED")
    return '"' + name.replace('"', '""') + '"'
def query_features(path, driver, layer, workdir, deadline):
    common = ["ogrinfo", "-ro", "-json", "-features", "-geom=NO", "-if", driver, "-dialect", "SQLITE"]; quoted = sql_identifier(layer)
    types = run_gdal(common + ["-sql", f"SELECT ST_GeometryType(geometry) AS geometry_type FROM {quoted} GROUP BY ST_GeometryType(geometry)", path], workdir, "types", deadline)
    valid = run_gdal(common + ["-sql", f"SELECT COUNT(*) AS invalid_count FROM {quoted} WHERE ST_IsValid(geometry) = 0", path], workdir, "validity", deadline)
    try:
        features = types["layers"][0]["features"]; invalid = valid["layers"][0]["features"][0]["properties"]["invalid_count"]; geometry = sorted({x["properties"]["geometry_type"] for x in features if isinstance(x.get("properties", {}).get("geometry_type"), str)})
    except (KeyError, IndexError, TypeError): raise InspectionError("PF203_GDAL_REJECTED")
    if not isinstance(invalid, int) or invalid < 0 or not geometry: raise InspectionError("PF203_GDAL_REJECTED")
    return geometry, invalid == 0
def vector_result(metadata, path, workdir, deadline):
    summary = geojson_summary(path, deadline) if metadata["driver"] == "GeoJSON" else None
    if metadata["driver"] == "GeoJSON": gdal_path, container = path, "GeoJSON"
    else: gdal_path, container = f"/vsizip/{path}/{shapefile_member(safe_zip_entries(path, deadline))}", "ZIP"
    info = run_gdal(["ogrinfo", "-ro", "-so", "-json", "-if", metadata["driver"], gdal_path], workdir, "summary", deadline); layers = info.get("layers") if isinstance(info.get("layers"), list) else []
    if not layers or len(layers) > MAX_VECTOR_LAYERS: raise InspectionError("PF203_RESOURCE_LIMIT")
    result, extents, cs, total = [], [], None, 0
    for layer in layers:
        if not isinstance(layer, dict) or not isinstance(layer.get("name"), str) or len(layer["name"]) > 256 or not isinstance(layer.get("featureCount"), int) or layer["featureCount"] < 0: raise InspectionError("PF203_GDAL_REJECTED")
        total += layer["featureCount"]
        if total > MAX_VECTOR_FEATURES: raise InspectionError("PF203_RESOURCE_LIMIT")
        for field in layer.get("geometryFields", []) if isinstance(layer.get("geometryFields"), list) else []:
            if isinstance(field, dict):
                candidate = extent_from(field.get("extent")); extents += [candidate] if candidate else []
                if cs is None and isinstance(field.get("coordinateSystem"), dict): cs = field["coordinateSystem"]
        types, valid = query_features(gdal_path, metadata["driver"], layer["name"], workdir, deadline); result.append({"name": layer["name"], "featureCount": layer["featureCount"], "geometryTypes": types, "valid": valid})
    crs = crs_result(cs, "xy" if summary else "unknown", summary["legacyCrs"] if summary else False)
    local = bool(summary and metadata["bytes"] <= 1024 * 1024 and summary["features"] <= 3000 and summary["coordinates"] <= 3000 and all(x["valid"] for x in result) and not summary["legacyCrs"])
    extent = [min(x[0] for x in extents), min(x[1] for x in extents), max(x[2] for x in extents), max(x[3] for x in extents)] if extents else None
    return {"driver": info.get("driverLongName") if isinstance(info.get("driverLongName"), str) else metadata["driver"], "container": container, "layers": result, "bands": [], "crs": crs, "extent": extent, "warnings": ["PF203_INVALID_GEOMETRY"] if any(not x["valid"] for x in result) else [], "recommendedRuntime": "local" if local else "server"}
def test_tiff_parser_delay(path, deadline):
    if not TEST_MODE: return
    try:
        with open(path, "rb") as source: enabled = b"PF203_TEST_TIFF_DELAY" in source.read(MAX_INPUT_BYTES)
    except OSError: enabled = False
    if not enabled: return
    process = None
    try:
        process = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--pf203-test-tiff-parser-child"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        while True: time.sleep(min(.05, remaining(deadline)))
    finally:
        if process and process.poll() is None:
            try: os.killpg(process.pid, signal.SIGTERM); process.wait(timeout=.2)
            except (OSError, subprocess.SubprocessError):
                try: os.killpg(process.pid, signal.SIGKILL)
                except OSError: pass
def tiff_safe_layout(path, deadline):
    size = os.path.getsize(path); intervals = []
    def add(start, length):
        if start < 0 or length < 0 or start + length > size: raise InspectionError("PF203_ARCHIVE_MALFORMED")
        end = start + length
        intervals.append((start, end)); return end
    try:
        test_tiff_parser_delay(path, deadline)
        with open(path, "rb") as source:
            order, magic = source.read(2), source.read(2)
            admitted_magic = {b"II": {b"*\x00": False, b"+\x00": True}, b"MM": {b"\x00*": False, b"\x00+": True}}
            if order not in admitted_magic or magic not in admitted_magic[order]: raise InspectionError("PF203_ARCHIVE_MALFORMED", "tiff_header")
            endian = "<" if order == b"II" else ">"; big = admitted_magic[order][magic]
            if big:
                offset_width, reserved, first_raw = source.read(2), source.read(2), source.read(8)
                if len(offset_width) != 2 or len(reserved) != 2 or len(first_raw) != 8 or struct.unpack(endian + "H", offset_width)[0] != 8 or reserved != b"\x00\x00": raise InspectionError("PF203_ARCHIVE_MALFORMED")
                first = struct.unpack(endian + "Q", first_raw)[0]; count_size, entry_size, offset_size, header = 8, 20, 8, 16
            else:
                first_raw = source.read(4); first = struct.unpack(endian + "I", first_raw)[0]; count_size, entry_size, offset_size, header = 2, 12, 4, 8
            intervals.append((0, header)); types = {1:1,2:1,3:2,4:4,5:8,6:1,7:1,8:2,9:4,10:8,11:4,12:8,16:8,17:8,18:8}; todo, seen = [first], set()
            while todo:
                remaining(deadline)
                offset = todo.pop()
                if not offset or offset in seen: raise InspectionError("PF203_ARCHIVE_MALFORMED")
                seen.add(offset); source.seek(offset); raw = source.read(count_size)
                if len(raw) != count_size: raise InspectionError("PF203_ARCHIVE_MALFORMED")
                count = struct.unpack(endian + ("Q" if big else "H"), raw)[0]
                if count > 4096: raise InspectionError("PF203_ARCHIVE_MALFORMED")
                add(offset, count_size + count * entry_size + offset_size); tags = {}
                for _ in range(count):
                    remaining(deadline)
                    entry = source.read(entry_size)
                    if len(entry) != entry_size: raise InspectionError("PF203_ARCHIVE_MALFORMED")
                    tag, kind = struct.unpack_from(endian + "HH", entry); amount = struct.unpack_from(endian + ("Q" if big else "I"), entry, 4)[0]
                    if tag in tags or kind not in types or amount == 0 or amount > MAX_INPUT_BYTES or amount * types[kind] > MAX_INPUT_BYTES: raise InspectionError("PF203_ARCHIVE_MALFORMED", "tiff_ifd_entry")
                    byte_count = amount * types[kind]; raw_value = entry[12:20] if big else entry[8:12]
                    if byte_count > len(raw_value):
                        data_offset = struct.unpack(endian + ("Q" if big else "I"), raw_value)[0]; add(data_offset, byte_count); pos = source.tell(); source.seek(data_offset); values = source.read(byte_count); source.seek(pos)
                    else:
                        # TIFF inline values are left-justified in this field;
                        # the remaining bytes are padding and must be zero in
                        # both declared byte orders.
                        if any(raw_value[byte_count:]): raise InspectionError("PF203_ARCHIVE_MALFORMED", "tiff_inline")
                        values = raw_value[:byte_count]
                    tags[tag] = (kind, amount, values)
                next_raw = source.read(offset_size); next_offset = struct.unpack(endian + ("Q" if big else "I"), next_raw)[0]
                if next_offset: todo.append(next_offset)
                if 330 in tags:
                    kind, amount, values = tags[330]; fmt = {4:"I",16:"Q",18:"Q"}.get(kind)
                    if not fmt: raise InspectionError("PF203_ARCHIVE_MALFORMED")
                    todo.extend(struct.unpack_from(endian + fmt, values, i * types[kind])[0] for i in range(amount))
                for off_tag, len_tag in ((273,279),(324,325)):
                    if (off_tag in tags) != (len_tag in tags): raise InspectionError("PF203_ARCHIVE_MALFORMED")
                    if off_tag in tags:
                        ko, no, vo = tags[off_tag]; kl, nl, vl = tags[len_tag]; fo, fl = {3:"H",4:"I",16:"Q"}.get(ko), {3:"H",4:"I",16:"Q"}.get(kl)
                        if not fo or not fl or no != nl: raise InspectionError("PF203_ARCHIVE_MALFORMED")
                        for i in range(no):
                            remaining(deadline)
                            length = struct.unpack_from(endian + fl, vl, i * types[kl])[0]
                            if length == 0: raise InspectionError("PF203_ARCHIVE_MALFORMED")
                            add(struct.unpack_from(endian + fo, vo, i * types[ko])[0], length)
        ordered = sorted(intervals)
        if any(earlier[1] > later[0] for earlier, later in zip(ordered, ordered[1:])): raise InspectionError("PF203_ARCHIVE_MALFORMED")
        # Every non-referenced byte is alignment/padding and must therefore be
        # zero.  This permits ordinary TIFF layout padding without scanning
        # referenced compressed image data, while closing interior/trailing
        # gaps that can otherwise carry a second parser's archive records.
        cursor = 0
        with open(path, "rb") as source:
            for start, end in ordered:
                if start > cursor:
                    source.seek(cursor)
                    if any(source.read(start - cursor)): raise InspectionError("PF203_ARCHIVE_MALFORMED", "tiff_layout")
                cursor = max(cursor, end)
            if cursor < size:
                source.seek(cursor)
                if any(source.read(size - cursor)): raise InspectionError("PF203_ARCHIVE_MALFORMED", "tiff_layout")
    except (OSError, struct.error): raise InspectionError("PF203_ARCHIVE_MALFORMED")
def raster_result(metadata, path, workdir, deadline):
    tiff_safe_layout(path, deadline); info = run_gdal(["gdalinfo", "-json", "-norat", "-nogcp", "-if", "GTiff", path], workdir, "raster", deadline); size, bands = info.get("size"), info.get("bands")
    if not isinstance(size, list) or len(size) != 2 or not all(isinstance(x, int) and x > 0 for x in size): raise InspectionError("PF203_GDAL_REJECTED")
    if size[0] > MAX_RASTER_DIMENSION or size[1] > MAX_RASTER_DIMENSION or size[0] * size[1] > MAX_RASTER_PIXELS or not isinstance(bands, list) or not bands or len(bands) > MAX_RASTER_BANDS: raise InspectionError("PF203_RESOURCE_LIMIT")
    result = [{"index": x.get("band"), "dataType": x.get("type"), "nodata": float(x["noDataValue"]) if finite(x.get("noDataValue")) else None, "colorInterpretation": x.get("colorInterpretation") if isinstance(x.get("colorInterpretation"), str) else None} for x in bands if isinstance(x, dict)]
    if len(result) != len(bands) or any(not isinstance(x["index"], int) or not isinstance(x["dataType"], str) for x in result): raise InspectionError("PF203_GDAL_REJECTED")
    corners = info.get("cornerCoordinates") if isinstance(info.get("cornerCoordinates"), dict) else {}; points = [x for x in corners.values() if isinstance(x, list) and len(x) >= 2 and finite(x[0]) and finite(x[1])]
    return {"driver": info.get("driverLongName") if isinstance(info.get("driverLongName"), str) else "GTiff", "container": "TIFF", "layers": [], "bands": result, "crs": crs_result(info.get("coordinateSystem")), "extent": [min(x[0] for x in points),min(x[1] for x in points),max(x[0] for x in points),max(x[1] for x in points)] if len(points) >= 4 else None, "warnings": [], "recommendedRuntime": "server"}
def inspect(request, metadata, deadline):
    os.makedirs(STAGE_ROOT, mode=0o700, exist_ok=True); workdir = tempfile.mkdtemp(prefix="pf203-", dir=STAGE_ROOT)
    try:
        path = stage_body(request, metadata, workdir, deadline); details = raster_result(metadata, path, workdir, deadline) if metadata["driver"] == "GTiff" else vector_result(metadata, path, workdir, deadline)
        return {"ok": True, "result": {"version":"1.0", "jobId":metadata["jobId"], "input": {"artifactId":metadata["artifactId"], "mimeType":metadata["mimeType"], "bytes":metadata["bytes"], "sha256":metadata["sha256"]}, **details}}
    finally: shutil.rmtree(workdir, ignore_errors=True)

# PF-204 is intentionally a separate, tighter protocol from inspection.  The
# Worker sends a canonical PF-202 object body; this endpoint never accepts a
# filename, path, command, SQL, shell fragment, or driver option from callers.
def pf204_header(headers, name, reject_comma=True):
    values = headers.get_all(name)
    if values is None or len(values) != 1 or not values[0] or len(values[0]) > 2048 or (reject_comma and "," in values[0]): raise ExecutionError("PF204_INVALID_REQUEST")
    return values[0]
def pf204_plan(value):
    if not isinstance(value, dict) or set(value) != {"version", "operations"} or value.get("version") != PF204_PROTOCOL or not isinstance(value.get("operations"), list) or not 1 <= len(value["operations"]) <= 5: raise ExecutionError("PF204_INVALID_REQUEST")
    order, prior, steps = {"assign_crs": 0, "repair": 1, "reproject": 2, "convert": 3, "package": 4}, -1, []
    for step in value["operations"]:
        if not isinstance(step, dict) or not isinstance(step.get("operation"), str) or step["operation"] not in order or order[step["operation"]] <= prior: raise ExecutionError("PF204_INVALID_REQUEST")
        operation = step["operation"]; prior = order[operation]
        if operation == "assign_crs":
            if set(step) != {"operation", "crs"} or not isinstance(step["crs"], str) or not PF204_CRS.fullmatch(step["crs"]): raise ExecutionError("PF204_CRS_INVALID")
        elif operation == "repair":
            if step != {"operation": "repair", "strategy": "make_valid"}: raise ExecutionError("PF204_INVALID_REQUEST")
        elif operation == "reproject":
            if set(step) != {"operation", "sourceCrs", "targetCrs"} or not isinstance(step["sourceCrs"], str) or not isinstance(step["targetCrs"], str) or not PF204_CRS.fullmatch(step["sourceCrs"]) or not PF204_CRS.fullmatch(step["targetCrs"]) or step["sourceCrs"] == step["targetCrs"]: raise ExecutionError("PF204_CRS_UNCONFIRMED")
        elif operation == "convert":
            if set(step) != {"operation", "driver"} or step.get("driver") not in {"GeoJSON", "GPKG"}: raise ExecutionError("PF204_DRIVER_DENIED")
        elif step != {"operation": "package", "format": "zip"}: raise ExecutionError("PF204_INVALID_REQUEST")
        steps.append(step)
    return steps
def pf204_metadata(headers):
    if headers.get_all("Transfer-Encoding") is not None: raise ExecutionError("PF204_INVALID_REQUEST")
    protocol, job_id, artifact_id = pf204_header(headers, "x-pf204-protocol"), pf204_header(headers, "x-pf204-job-id"), pf204_header(headers, "x-pf204-artifact-id")
    attempt, sha256, length, content_type = pf204_header(headers, "x-pf204-attempt"), pf204_header(headers, "x-pf204-input-sha256"), pf204_header(headers, "Content-Length"), pf204_header(headers, "Content-Type")
    if protocol != PF204_PROTOCOL or not require_uuid(job_id) or not require_uuid(artifact_id) or not attempt.isdigit() or int(attempt) < 1 or SHA256.fullmatch(sha256) is None or not length.isdigit() or content_type not in {"application/geo+json", "application/zip"}: raise ExecutionError("PF204_INVALID_REQUEST")
    bytes = int(length)
    if not 0 < bytes <= PF204_MAX_INPUT_BYTES: raise ExecutionError("PF204_RESOURCE_LIMIT")
    try: plan = pf204_plan(json.loads(pf204_header(headers, "x-pf204-plan", False)))
    except (json.JSONDecodeError, UnicodeDecodeError): raise ExecutionError("PF204_INVALID_REQUEST")
    return {"jobId": job_id, "artifactId": artifact_id, "attempt": int(attempt), "sha256": sha256, "bytes": bytes, "mimeType": content_type, "plan": plan}
def pf204_stage(request, metadata, workdir, deadline):
    suffix = ".geojson" if metadata["mimeType"] == "application/geo+json" else ".zip"; path = os.path.join(workdir, "input" + suffix)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600); digest, left = hashlib.sha256(), metadata["bytes"]
    try:
        while left:
            request.connection.settimeout(max(.1, deadline - time.monotonic())); chunk = request.rfile.read(min(65536, left))
            if not chunk: raise ExecutionError("PF204_INVALID_REQUEST")
            digest.update(chunk); view = memoryview(chunk)
            while view:
                wrote = os.write(fd, view)
                if wrote <= 0: raise ExecutionError("PF204_RESOURCE_LIMIT")
                view = view[wrote:]
            left -= len(chunk)
        if digest.hexdigest() != metadata["sha256"]: raise ExecutionError("PF204_INVALID_REQUEST")
    finally: os.close(fd)
    return path
def pf204_limits():
    resource.setrlimit(resource.RLIMIT_CPU, (PF204_TIMEOUT_SECONDS + 2, PF204_TIMEOUT_SECONDS + 2)); resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, 512 * 1024 * 1024)); resource.setrlimit(resource.RLIMIT_FSIZE, (PF204_MAX_OUTPUT_BYTES, PF204_MAX_OUTPUT_BYTES))
def pf204_process(argv, deadline, capture=False):
    process = None
    try:
        process = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE if capture else subprocess.DEVNULL, stderr=subprocess.DEVNULL, preexec_fn=pf204_limits, start_new_session=True, env={**os.environ, "PROJ_NETWORK": "OFF"})
        stdout, _ = process.communicate(timeout=max(.1, deadline - time.monotonic()))
    except subprocess.TimeoutExpired:
        if process is not None:
            try: os.killpg(process.pid, signal.SIGTERM); process.wait(timeout=.2)
            except (OSError, subprocess.SubprocessError):
                try: os.killpg(process.pid, signal.SIGKILL)
                except OSError: pass
        raise ExecutionError("PF204_RESOURCE_LIMIT")
    except (OSError, subprocess.SubprocessError): raise ExecutionError("PF204_EXECUTION_FAILED")
    if process.returncode: raise ExecutionError("PF204_EXECUTION_FAILED")
    return stdout if capture else None
def pf204_run(argv, deadline):
    pf204_process(argv, deadline)
def pf204_json(argv, deadline):
    try: value = json.loads(pf204_process(argv, deadline, True))
    except (TypeError, ValueError, json.JSONDecodeError): raise ExecutionError("PF204_OUTPUT_INVALID")
    if not isinstance(value, dict): raise ExecutionError("PF204_OUTPUT_INVALID")
    return value
def pf204_source(path, mime_type, deadline):
    if mime_type == "application/geo+json": return path
    return f"/vsizip/{path}/{shapefile_member(safe_zip_entries(path, deadline))}"
def pf204_current_source(path, driver, deadline):
    return pf204_source(path, "application/zip", deadline) if driver == "ZIP" else path
def pf204_ogr_driver(driver):
    return "GeoJSON" if driver == "GeoJSON" else "ESRI Shapefile" if driver == "ZIP" else "GPKG"
def pf204_reprojection_preflight(source_crs, target_crs, deadline):
    try: report = pf204_process(["projinfo", "-s", source_crs, "-t", target_crs, "--grid-check", "known_available"], deadline, True).decode("utf-8", "strict").lower()
    except (UnicodeDecodeError, ExecutionError): raise ExecutionError("PF204_CRS_GRID_UNAVAILABLE")
    # `known_available` filters unavailable grids.  A remaining ballpark/no-op
    # candidate is not an approved transformation for this execution protocol.
    if "ballpark" in report or "grid missing" in report or "needed but not found" in report: raise ExecutionError("PF204_CRS_GRID_UNAVAILABLE")
def pf204_geometry_valid(path, driver, deadline):
    source = pf204_current_source(path, driver, deadline)
    details = pf204_json(["ogrinfo", "-ro", "-so", "-json", "-if", pf204_ogr_driver(driver), source], deadline)
    layers = details.get("layers")
    if not isinstance(layers, list) or not layers: raise ExecutionError("PF204_OUTPUT_INVALID")
    for layer in layers:
        name = layer.get("name") if isinstance(layer, dict) else None
        if not isinstance(name, str) or not name: raise ExecutionError("PF204_OUTPUT_INVALID")
        fields = layer.get("geometryFields") if isinstance(layer, dict) else None
        if not isinstance(fields, list) or not fields: raise ExecutionError("PF204_OUTPUT_INVALID")
        for field in fields:
            field_name = field.get("name") if isinstance(field, dict) else None
            if not isinstance(field_name, str): raise ExecutionError("PF204_OUTPUT_INVALID")
            geometry = "geometry" if field_name == "" else f'"{field_name.replace(chr(34), chr(34) * 2)}"'
            query = f'SELECT ST_IsValid({geometry}) AS valid FROM "{name.replace(chr(34), chr(34) * 2)}"'
            result = pf204_json(["ogrinfo", "-ro", "-dialect", "SQLITE", "-sql", query, "-features", "-json", source], deadline)
            result_layers = result.get("layers")
            if not isinstance(result_layers, list) or len(result_layers) != 1 or not isinstance(result_layers[0], dict): raise ExecutionError("PF204_OUTPUT_INVALID")
            features = result_layers[0].get("features")
            if not isinstance(features, list) or not features: raise ExecutionError("PF204_OUTPUT_INVALID")
            for feature in features:
                properties = feature.get("properties") if isinstance(feature, dict) else None
                if not isinstance(properties, dict) or properties.get("valid") != 1: raise ExecutionError("PF204_OUTPUT_INVALID")
def pf204_validate(path, driver, deadline):
    source = pf204_current_source(path, driver, deadline)
    pf204_run(["ogrinfo", "-ro", "-so", "-json", "-if", pf204_ogr_driver(driver), source], deadline)
    if not os.path.isfile(path) or not 0 < os.path.getsize(path) <= PF204_MAX_OUTPUT_BYTES: raise ExecutionError("PF204_OUTPUT_INVALID")
    # Convert through a fixed GeoJSON driver solely to prove every emitted
    # coordinate is finite before the Worker can persist an output artifact.
    probe = path + ".finite.geojson"
    try: pf204_run(["ogr2ogr", "-f", "GeoJSON", probe, source], deadline); geojson_summary(probe, deadline); pf204_geometry_valid(path, driver, deadline)
    except InspectionError: raise ExecutionError("PF204_OUTPUT_INVALID")
    finally:
        try: os.unlink(probe)
        except OSError: pass
def pf204_package(path, driver, workdir):
    extension = ".geojson" if driver == "GeoJSON" else ".zip" if driver == "ZIP" else ".gpkg"; output = os.path.join(workdir, "package.zip")
    with zipfile.ZipFile(output, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=9, strict_timestamps=True) as archive:
        for name, content in (("data" + extension, None), ("manifest.json", json.dumps({"version": "pf204-package-v1", "driver": driver}, separators=(",", ":")).encode())):
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0)); info.compress_type = zipfile.ZIP_DEFLATED; info.external_attr = 0o100600 << 16
            archive.writestr(info, open(path, "rb").read() if content is None else content)
    return output
def execute(request, metadata, deadline):
    os.makedirs(STAGE_ROOT, mode=0o700, exist_ok=True); workdir = tempfile.mkdtemp(prefix="pf204-", dir=STAGE_ROOT)
    try:
        source, current_driver, packaged, transformed = pf204_stage(request, metadata, workdir, deadline), "GeoJSON" if metadata["mimeType"] == "application/geo+json" else "ZIP", False, False
        if metadata["mimeType"] == "application/geo+json":
            try: geojson_summary(source, deadline)
            except InspectionError: raise ExecutionError("PF204_INVALID_REQUEST")
        current = source
        for index, step in enumerate(metadata["plan"]):
            operation = step["operation"]
            if operation == "package": packaged = True; continue
            if operation != "repair": pf204_geometry_valid(current, current_driver, deadline)
            output = os.path.join(workdir, f"step-{index}" + (".geojson" if operation == "convert" and step["driver"] == "GeoJSON" else ".gpkg"))
            input_source = pf204_current_source(current, current_driver, deadline)
            if operation == "assign_crs": argv = ["ogr2ogr", "-f", "GPKG", "-a_srs", step["crs"], output, input_source]
            elif operation == "repair": argv = ["ogr2ogr", "-f", "GPKG", "-makevalid", output, input_source]
            elif operation == "reproject":
                pf204_reprojection_preflight(step["sourceCrs"], step["targetCrs"], deadline)
                argv = ["ogr2ogr", "-f", "GPKG", "-s_srs", step["sourceCrs"], "-t_srs", step["targetCrs"], output, input_source]
            else: argv = ["ogr2ogr", "-f", step["driver"], output, input_source]
            pf204_run(argv, deadline); current, current_driver, transformed = output, "GeoJSON" if output.endswith(".geojson") else "GPKG", True
        pf204_validate(current, current_driver, deadline)
        final = pf204_package(current, current_driver, workdir) if packaged else current
        if not 0 < os.path.getsize(final) <= PF204_MAX_OUTPUT_BYTES: raise ExecutionError("PF204_OUTPUT_INVALID")
        with open(final, "rb") as result: return result.read(), current_driver, "application/zip" if packaged else ("application/geo+json" if current_driver == "GeoJSON" else "application/geopackage+sqlite3")
    finally: shutil.rmtree(workdir, ignore_errors=True)

class InspectionHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def setup(self): super().setup(); self.connection.settimeout(3)
    def log_message(self, *_args): return
    def reply(self, status, payload, close=False, test_stage=None):
        body = json.dumps(payload, separators=(",", ":")).encode(); self.send_response(status); self.send_header("Content-Type", "application/json"); self.send_header("Cache-Control", "no-store"); self.send_header("Content-Length", str(len(body)))
        if TEST_MODE and test_stage: self.send_header("X-PF203-Test-Stage", test_stage)
        if close: self.send_header("Connection", "close"); self.close_connection = True
        self.end_headers(); self.wfile.write(body)
    def reply_bytes(self, body, driver, mime_type):
        try: version = subprocess.run(["gdalinfo", "--version"], check=True, capture_output=True, text=True, timeout=3).stdout.strip()
        except (OSError, subprocess.SubprocessError): return self.reply(503, {"ok": False, "code": "PF204_EXECUTION_FAILED"}, True)
        digest = hashlib.sha256(body).hexdigest(); self.send_response(200); self.send_header("Content-Type", mime_type); self.send_header("Cache-Control", "no-store"); self.send_header("Content-Length", str(len(body))); self.send_header("X-PF204-Output-Bytes", str(len(body))); self.send_header("X-PF204-Output-SHA256", digest); self.send_header("X-PF204-Driver", driver)
        self.send_header("X-PF204-GDAL-Version", version[:128]); self.send_header("Connection", "close"); self.end_headers(); self.wfile.write(body); self.close_connection = True
    def do_GET(self): self.reply(200, {"status":"ok"}) if self.path == "/healthz" else self.reply(404, {"error":"not_found"})
    def do_POST(self):
        if self.path == "/control":
            length = self.headers.get("Content-Length")
            if length is None or not length.isdigit() or int(length) > 512:
                return self.reply(400, {"error":"invalid_control_payload"}, True)
            try: payload = json.loads(self.rfile.read(int(length)))
            except (UnicodeDecodeError, json.JSONDecodeError): return self.reply(400, {"error":"invalid_control_payload"})
            if not isinstance(payload, dict): return self.reply(400, {"error":"invalid_control_payload"})
            correlation_id = payload.get("correlation_id")
            if payload.get("action") != "gdal-version" or not isinstance(correlation_id, str) or not correlation_id.startswith("pf201-"):
                return self.reply(400, {"error":"action_not_allowed"})
            try: version = subprocess.run(["gdalinfo", "--version"], check=True, capture_output=True, text=True, timeout=3).stdout.strip()
            except (OSError, subprocess.SubprocessError): return self.reply(503, {"error":"gdal_unavailable"})
            return self.reply(200, {"correlation_id":correlation_id, "gdal_version":version})
        if self.path == "/execute":
            if not self.server.execution_slots.acquire(False): return self.reply(429, {"ok": False, "code": "PF204_RESOURCE_LIMIT"}, True)
            try:
                body, driver, mime_type = execute(self, pf204_metadata(self.headers), time.monotonic() + PF204_TIMEOUT_SECONDS)
                return self.reply_bytes(body, driver, mime_type)
            except ExecutionError as error: return self.reply(400, {"ok": False, "code": error.code}, True)
            except (BrokenPipeError, ConnectionError): return None
            except Exception: return self.reply(503, {"ok": False, "code": "PF204_EXECUTION_FAILED"}, True)
            finally: self.server.execution_slots.release()
        if self.path != "/inspect": return self.reply(404, {"error":"not_found"}, True)
        if not self.server.inspection_slots.acquire(False): return self.reply(429, failure("PF203_RESOURCE_LIMIT"), True)
        try: return self.reply(200, inspect(self, parse_headers(self.headers), time.monotonic() + REQUEST_TIMEOUT_SECONDS), True)
        except InspectionError as error: return self.reply(400, failure(error.code), True, error.test_stage)
        except (BrokenPipeError, ConnectionError): return None
        except Exception: return self.reply(503, failure("PF203_CONTAINER_PROTOCOL"), True)
        finally: self.server.inspection_slots.release()
class InspectionServer(ThreadingHTTPServer):
    daemon_threads = True
    def __init__(self, *args): super().__init__(*args); import threading; self.inspection_slots = threading.BoundedSemaphore(1); self.execution_slots = threading.BoundedSemaphore(1)
if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--geojson-helper": geojson_helper(sys.argv[2])
    elif len(sys.argv) == 3 and sys.argv[1] == "--pf203-test-gdal" and TEST_MODE and sys.argv[2] in ("delay", "allocate"): test_gdal_helper(sys.argv[2])
    elif len(sys.argv) == 2 and sys.argv[1] in ("--pf203-test-child", "--pf203-test-tiff-parser-child") and TEST_MODE: time.sleep(60)
    else: InspectionServer(("0.0.0.0", int(os.environ.get("PF203_PORT", "8080"))), InspectionHandler).serve_forever()
