import importlib.util
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch


CONVERSION = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("conversion_container", CONVERSION / "container" / "server.py")
server = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(server)


class RuntimeEvidenceTest(unittest.TestCase):
    def test_geos_version_reads_c_api_and_formats_bounded_header(self):
        function = Mock(return_value=b"3.14.1-CAPI-1.20.5")
        library = Mock(GEOSversion=function)
        with patch.object(server.ctypes, "CDLL", return_value=library) as load:
            self.assertEqual(server.geos_version(), "GEOS 3.14.1-CAPI-1.20.5")
        load.assert_called_once_with("libgeos_c.so.1")
        self.assertIs(function.restype, server.ctypes.c_char_p)

    def test_geos_version_fails_closed_for_missing_malformed_or_unsafe_values(self):
        with patch.object(server.ctypes, "CDLL", side_effect=OSError("missing library")):
            with self.assertRaises(OSError): server.geos_version()
        for raw in (b"3.14", b"3.14.1\r\nInjected: yes", b"3.14.1\x00Injected", b"3.14.1-unsafe", b"\xff"):
            function = Mock(return_value=raw)
            with patch.object(server.ctypes, "CDLL", return_value=Mock(GEOSversion=function)):
                with self.assertRaises(OSError): server.geos_version()

    def run_command(self, workdir, allocation):
        evidence = server.RuntimeEvidence(workdir)
        token = server.PF204_EVIDENCE.set(evidence)
        try:
            code = f"value = bytearray({allocation}); print(len(value))"
            server.pf204_process([sys.executable, "-c", code], time.monotonic() + 30)
        finally:
            server.PF204_EVIDENCE.reset(token)
        return evidence

    def test_sequential_jobs_have_independent_memory_peaks(self):
        with tempfile.TemporaryDirectory(prefix="pf205-memory-") as root:
            first_dir = os.path.join(root, "first")
            second_dir = os.path.join(root, "second")
            os.mkdir(first_dir)
            os.mkdir(second_dir)
            first = self.run_command(first_dir, 64 * 1024 * 1024)
            second = self.run_command(second_dir, 1 * 1024 * 1024)
            self.assertIsNotNone(first.peak_memory_bytes)
            self.assertIsNotNone(second.peak_memory_bytes)
            self.assertGreater(first.peak_memory_bytes, second.peak_memory_bytes + 16 * 1024 * 1024)

    def test_disk_peak_is_maximum_stage_and_not_inherited(self):
        with tempfile.TemporaryDirectory(prefix="pf205-disk-") as root:
            first_dir = os.path.join(root, "first")
            second_dir = os.path.join(root, "second")
            os.mkdir(first_dir)
            os.mkdir(second_dir)
            first = server.RuntimeEvidence(first_dir)
            first_path = os.path.join(first_dir, "stage")
            Path(first_path).write_bytes(b"a" * 128)
            first.observe_disk()
            Path(first_path).write_bytes(b"b" * 16)
            first.observe_disk()
            second = server.RuntimeEvidence(second_dir)
            Path(os.path.join(second_dir, "stage")).write_bytes(b"c" * 16)
            second.observe_disk()
            self.assertEqual(first.peak_disk_bytes, 128)
            self.assertEqual(second.peak_disk_bytes, 16)

    def test_headers_are_bounded_and_typed(self):
        with tempfile.TemporaryDirectory(prefix="pf205-headers-") as root:
            evidence = server.RuntimeEvidence(root)
            evidence.peak_memory_bytes = 1024
            evidence.observe_disk()
            evidence.set_input_facts(1, 0, {"status": "unknown", "axisOrder": "unknown", "authority": None})
            evidence.record_operation("convert", ["ogr2ogr", "-f", "GeoJSON"], {"driver": "GeoJSON"}, [], ["driver conversion executed"])
            evidence.set_fidelity(True, True)
            headers = evidence.headers()
            self.assertLessEqual(len(headers["x-pf204-effective-operations"]), 4096)
            self.assertEqual(json.loads(headers["x-pf204-used-proj-grids"]), [])
            self.assertEqual(json.loads(headers["x-pf204-fidelity"])["tier"], "F1")

    def test_f2_requires_bounded_reference_and_rejects_loss(self):
        with tempfile.TemporaryDirectory(prefix="pf205-f2-") as root:
            evidence = server.RuntimeEvidence(root)
            evidence.peak_memory_bytes = 1024
            evidence.observe_disk()
            evidence.set_input_facts(1, 0, {"status": "known", "axisOrder": "xy", "authority": "EPSG:4326"})
            evidence.mark_spatial_change()
            evidence.record_fidelity({
                "referenceDelta": 0.019,
                "featureCountBefore": 2,
                "featureCountAfter": 2,
                "coordinateCountBefore": 4,
                "coordinateCountAfter": 4,
                "targetCrsMatch": True,
                "geometryTypeChanged": False,
                "lossCount": 0,
            }, [])
            evidence.set_fidelity(True, True)
            self.assertTrue(evidence.headers()["x-pf204-fidelity"])

            lossy = server.RuntimeEvidence(root)
            lossy.peak_memory_bytes = 1024
            lossy.observe_disk()
            lossy.set_input_facts(1, 0, {"status": "known", "axisOrder": "xy", "authority": "EPSG:4326"})
            lossy.mark_spatial_change()
            lossy.record_fidelity({
                "referenceDelta": 0.021,
                "featureCountBefore": 2,
                "featureCountAfter": 1,
                "coordinateCountBefore": 4,
                "coordinateCountAfter": 2,
                "targetCrsMatch": True,
                "geometryTypeChanged": True,
                "lossCount": 1,
            }, ["feature_count_changed"])
            lossy.set_fidelity(True, True)
            with self.assertRaises(server.ExecutionError): lossy.headers()

    def test_image_pins_time_package(self):
        dockerfile = (CONVERSION / "container" / "Dockerfile").read_text(encoding="utf-8")
        self.assertIn("time=1.9-0.4", dockerfile)

    def test_projected_non_metre_units_are_converted_for_f2(self):
        scale = server.pf204_crs_unit_scale("EPSG:2263", time.monotonic() + 10)
        self.assertAlmostEqual(scale, 0.304800609601219, places=12)
        self.assertAlmostEqual(server.pf204_max_delta([[100, 100]], [[100.1, 100]], unit_scale=scale), 0.0304800609601219, places=12)

    def test_f2_semantic_facts_reject_typed_property_and_nested_geometry_changes(self):
        base = {
            "featureCount": 1,
            "coordinateCount": 1,
            "samples": [[1.0, 2.0]],
            "propertySchema": [(("value", "number"),)],
            "geometryTypes": ["GeometryCollection", "Point"],
            "geometryDigest": "a" * 64,
        }
        typed = {**base, "propertySchema": [(("value", "string"),)]}
        nested = {**base, "geometryTypes": ["GeometryCollection", "LineString"]}
        _, typed_losses = server.pf204_fidelity_check("assign_crs", base, typed, "", base)
        _, nested_losses = server.pf204_fidelity_check("assign_crs", base, nested, "", base)
        self.assertIn("property_schema_changed", typed_losses)
        self.assertIn("geometry_type_changed", nested_losses)

    def test_maximum_spatial_plan_fits_receipt_metric_bound(self):
        with tempfile.TemporaryDirectory(prefix="pf205-metrics-") as root:
            evidence = server.RuntimeEvidence(root)
            common = {
                "referenceDelta": 0.0,
                "featureCountBefore": 1,
                "featureCountAfter": 1,
                "coordinateCountBefore": 4,
                "coordinateCountAfter": 4,
                "propertySchemaPreserved": True,
                "geometryTypeChanged": False,
                "lossCount": 0,
            }
            evidence.record_fidelity({**common, "targetCrsMatch": True}, [], "assign_crs")
            evidence.record_fidelity({
                **common,
                "invalidCountBefore": 1,
                "invalidCountAfter": 0,
                "geometryChanged": True,
                "geometryDelta": 0.0,
            }, [], "repair")
            evidence.record_fidelity({**common, "referenceDelta": 0.01, "targetCrsMatch": True}, [], "reproject")
            evidence.set_fidelity(True, True)
            self.assertLessEqual(len(evidence.fidelity["metrics"]), 32)


if __name__ == "__main__":
    unittest.main()
