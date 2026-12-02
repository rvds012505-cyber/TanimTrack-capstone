import base64
import json
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from fastapi import HTTPException
from pydantic import ValidationError

from main import (
    GEMINI_MODEL,
    PROMPT,
    PlantAnalysis,
    analyze_plant_image,
    call_gemini,
    gemini_error_response,
    get_gemini_client,
)


class GeminiScannerRequestTests(unittest.TestCase):
    def test_prompt_includes_non_crop_and_dried_plants_without_forcing_species(self):
        self.assertIn("Do not limit identification to particular crops", PROMPT)
        self.assertIn("dried, wilted, or unhealthy plant material is still a plant", PROMPT)
        self.assertIn("broad visual label", PROMPT)
        self.assertIn("generic green leaves or an undifferentiated seedling are", PROMPT)

    def test_prompt_keeps_scan_recommendations_cautious_and_nonchemical(self):
        prompt = " ".join(PROMPT.split())
        self.assertIn("low-risk observation", prompt)
        self.assertIn("routine care", prompt)
        self.assertIn("Do not prescribe pesticides", prompt)
        self.assertIn("not confirmed diagnoses", prompt)

    def test_call_gemini_sends_inline_image_and_structured_schema(self):
        image = b"test-image-bytes"
        client = Mock()

        with patch("main.get_gemini_client", return_value=client):
            call_gemini(image, "image/jpeg")

        request = client.interactions.create.call_args.kwargs
        self.assertEqual(request["model"], GEMINI_MODEL)
        self.assertEqual(
            request["input"][1],
            {
                "type": "image",
                "data": base64.b64encode(image).decode("ascii"),
                "mime_type": "image/jpeg",
            },
        )
        self.assertEqual(request["response_format"]["schema"], PlantAnalysis.model_json_schema())

    def test_call_gemini_uses_the_selected_language_for_descriptive_fields(self):
        client = Mock()

        with patch("main.get_gemini_client", return_value=client):
            call_gemini(b"test-image-bytes", "image/jpeg", language="Filipino")

        prompt = client.interactions.create.call_args.kwargs["input"][0]["text"]
        self.assertIn("natural, understandable Filipino", prompt)
        self.assertIn("controlled category and status values exactly", prompt)

    def test_invalid_structured_output_gets_one_corrective_retry(self):
        valid_result = {
            "success": True,
            "plant_name": "unidentified leafy plant",
            "alternative_identifications": [],
            "identification_explanation": "Leaf shape is visible, but no species-specific features are shown.",
            "health_status": "Healthy",
            "plant_health": "Healthy",
            "leaf_condition": "Healthy-looking leaves",
            "growth_stage": "Vegetative Growth",
            "disease_risk": "No obvious visible symptoms",
            "discoloration": "No obvious discoloration",
            "detected_issue": None,
            "visible_symptoms": [],
            "possible_causes": [],
            "severity": "None",
            "confidence": "Medium",
            "analysis": "The visible leaves appear healthy.",
            "recommendations": ["Continue routine observation."],
            "prevention_tips": ["Check leaves regularly for changes."],
            "needs_verification": False,
        }
        with patch(
            "main.call_gemini",
            side_effect=[Mock(output_text="{}"), Mock(output_text=json.dumps(valid_result))],
        ) as call:
            result = analyze_plant_image(b"image-bytes", "image/jpeg")

        self.assertEqual(result.plant_name, "unidentified leafy plant")
        self.assertEqual(call.call_count, 2)
        self.assertFalse(call.call_args_list[0].kwargs["repair_invalid_output"])
        self.assertTrue(call.call_args_list[1].kwargs["repair_invalid_output"])

    def test_missing_api_key_fails_with_configuration_error(self):
        with patch("main.GEMINI_API_KEY", ""), patch("main.gemini_client", None):
            with self.assertRaises(HTTPException) as raised:
                get_gemini_client()

        self.assertEqual(raised.exception.status_code, 503)
        self.assertIn("not configured", raised.exception.detail)

    def test_upstream_error_statuses_remain_distinguishable(self):
        for upstream, expected in ((429, 429), (504, 504), (403, 503), (404, 503), (503, 503), (400, 502)):
            with self.subTest(upstream=upstream):
                with self.assertRaises(HTTPException) as raised:
                    gemini_error_response(SimpleNamespace(code=upstream))

                self.assertEqual(raised.exception.status_code, expected)


class PlantAnalysisSchemaTests(unittest.TestCase):
    def test_requires_unavailable_findings_when_no_plant_is_recognized(self):
        result = PlantAnalysis.model_validate({
            "success": True,
            "plant_name": None,
            "alternative_identifications": [],
            "identification_explanation": "No plant can be confirmed in the image.",
            "health_status": "Uncertain",
            "plant_health": "Unable to Determine",
            "leaf_condition": "Unable to Determine",
            "growth_stage": "Unable to Determine",
            "disease_risk": "Requires further inspection",
            "discoloration": "Unable to Determine",
            "detected_issue": None,
            "visible_symptoms": [],
            "possible_causes": [],
            "severity": "Unknown",
            "confidence": "Unknown",
            "analysis": "No recognizable plant is visible.",
            "recommendations": [],
            "prevention_tips": [],
            "needs_verification": True,
        })

        self.assertEqual(result.plant_health, "Unable to Determine")

    def test_rejects_unhealthy_claim_without_a_recognized_plant(self):
        with self.assertRaises(ValidationError):
            PlantAnalysis.model_validate({
                "success": True,
                "plant_name": None,
                "alternative_identifications": [],
                "identification_explanation": "No plant can be confirmed in the image.",
                "health_status": "Uncertain",
                "plant_health": "Unhealthy",
                "leaf_condition": "Unable to Determine",
                "growth_stage": "Unable to Determine",
                "disease_risk": "Requires further inspection",
                "discoloration": "Unable to Determine",
                "detected_issue": None,
                "visible_symptoms": [],
                "possible_causes": [],
                "severity": "Unknown",
                "confidence": "Unknown",
                "analysis": "No recognizable plant is visible.",
                "recommendations": [],
                "prevention_tips": [],
                "needs_verification": True,
            })

    def test_rejects_conflicting_health_categories(self):
        with self.assertRaises(ValidationError):
            PlantAnalysis.model_validate({
                "success": True,
                "plant_name": "Pechay",
                "alternative_identifications": ["Mustard greens"],
                "identification_explanation": "The broad leaf shape is consistent with these leafy crops.",
                "health_status": "Diseased",
                "plant_health": "Healthy",
                "leaf_condition": "Healthy-looking leaves",
                "growth_stage": "Vegetative Growth",
                "disease_risk": "No obvious visible symptoms",
                "discoloration": "No obvious discoloration",
                "detected_issue": "Possible leaf issue",
                "visible_symptoms": [],
                "possible_causes": [],
                "severity": "Low",
                "confidence": "Medium",
                "analysis": "Leaves appear healthy.",
                "recommendations": [],
                "prevention_tips": [],
                "needs_verification": False,
            })

    def test_rejects_healthy_status_when_the_assessment_reports_stress(self):
        with self.assertRaises(ValidationError):
            PlantAnalysis.model_validate({
                "success": True,
                "plant_name": "Pechay",
                "alternative_identifications": [],
                "identification_explanation": "The visible leaves are consistent with pechay.",
                "health_status": "Healthy",
                "plant_health": "Showing Possible Stress",
                "leaf_condition": "Yellowing",
                "growth_stage": "Vegetative Growth",
                "disease_risk": "Requires further inspection",
                "discoloration": "Yellowing",
                "detected_issue": None,
                "visible_symptoms": ["Yellow leaves"],
                "possible_causes": [],
                "severity": "None",
                "confidence": "Medium",
                "analysis": "The leaves show possible stress.",
                "recommendations": [],
                "prevention_tips": [],
                "needs_verification": False,
            })

    def test_rejects_symptoms_when_no_plant_is_recognized(self):
        with self.assertRaises(ValidationError):
            PlantAnalysis.model_validate({
                "success": True,
                "plant_name": None,
                "alternative_identifications": [],
                "identification_explanation": "No plant can be confirmed in the image.",
                "health_status": "Uncertain",
                "plant_health": "Unable to Determine",
                "leaf_condition": "Unable to Determine",
                "growth_stage": "Unable to Determine",
                "disease_risk": "Requires further inspection",
                "discoloration": "Unable to Determine",
                "detected_issue": None,
                "visible_symptoms": ["Yellow leaves"],
                "possible_causes": [],
                "severity": "Unknown",
                "confidence": "Unknown",
                "analysis": "No recognizable plant is visible.",
                "recommendations": [],
                "prevention_tips": [],
                "needs_verification": True,
            })


if __name__ == "__main__":
    unittest.main()
