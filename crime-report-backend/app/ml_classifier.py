"""Local TF-IDF hybrid crime classifier. Advisory only; officer review is mandatory."""
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity

from app.ml_preprocessing import clean_text

MODEL_PATH = Path(__file__).resolve().parent / "models" / "hybrid_crime_classifier.joblib"


@lru_cache(maxsize=1)
def _load_bundle():
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"Crime classification model not found: {MODEL_PATH}")
    return joblib.load(MODEL_PATH)


def predict_incident(description: str) -> dict:
    if not isinstance(description, str) or not description.strip():
        raise ValueError("Please provide an incident description.")
    cleaned = clean_text(description)
    if not cleaned:
        raise ValueError("Description contains no usable text after cleaning.")

    bundle = _load_bundle()
    vector = bundle["vectorizer"].transform([cleaned])
    classifier = bundle["classifier"]
    if not hasattr(classifier, "predict_proba"):
        raise RuntimeError("The installed model does not support probability scoring.")

    probabilities = classifier.predict_proba(vector)[0]
    classes = classifier.classes_
    best_idx = int(np.argmax(probabilities))
    candidate = str(classes[best_idx])
    confidence = float(probabilities[best_idx])

    similarities = cosine_similarity(vector, bundle["reference_matrix"])[0]
    max_similarity = float(np.max(similarities)) if similarities.size else 0.0
    thresholds = bundle.get("thresholds") or {}
    min_confidence = float(thresholds.get("min_confidence", 0.55))
    min_similarity = float(thresholds.get("min_similarity", 0.12))
    reasons = []
    if confidence < min_confidence:
        reasons.append("Prediction confidence is below the provisional threshold.")
    if max_similarity < min_similarity:
        reasons.append("Description has low TF-IDF similarity to stored training examples.")

    nearest_indices = np.argsort(similarities)[::-1][:3]
    nearest = [{
        "similarity": round(float(similarities[i]), 4),
        "category": str(bundle["reference_labels"][int(i)])
    } for i in nearest_indices]

    unknown = bool(reasons)
    return {
        "category": candidate,
        "candidate_category_for_reviewer": candidate,
        "suggested_category": None if unknown else candidate,
        "status": "UNKNOWN_NEEDS_REVIEW" if unknown else "SUGGESTED_CATEGORY_REQUIRES_OFFICER_REVIEW",
        "confidence_score_calibrated_on_synthetic_cv": round(confidence, 4),
        "max_training_similarity": round(max_similarity, 4),
        "unknown_reasons": reasons,
        "nearest_training_examples": nearest,
        "model_name": bundle.get("model_name", "TF-IDF classifier"),
        "probability_method": bundle.get("probability_method", "unknown"),
        "review_required": True,
        "severity": None,
        "priority": None,
        "reasoning": (
            "Local ML candidate based on TF-IDF text features. "
            + ("The system rejected this as uncertain or unfamiliar. " if unknown else "Both provisional acceptance checks passed. ")
            + "A qualified officer must verify the incident details and choose severity and priority."
        ),
        "indicators": [],
        "information_needed": [
            "Verify the incident facts and relevant evidence.",
            "Confirm the appropriate category under applicable procedures."
        ],
        "disclaimer": (
            "Local ML prototype trained on synthetic examples only; not validated on real police complaints. "
            "Confidence and similarity are heuristic signals, not guarantees. Every result requires officer review. "
            "The model does not determine guilt, suspects, charges, severity, priority, or police action."
        )
    }
