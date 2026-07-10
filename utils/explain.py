"""
Explainable AI Module
---------------------
Uses permutation-based feature importance to explain
why individual rows were flagged as anomalies.
Provides human-readable explanations for each prediction.
"""

import numpy as np
import pandas as pd


def explain_prediction(row_index, df, model, feature_names):
    """
    Explain why a specific row was flagged as anomalous.
    
    Uses a perturbation-based approach:
    1. Get baseline anomaly score for the row
    2. For each feature, replace with median value
    3. Measure how score changes - bigger change = more important feature
    
    Returns:
        explanation: dict with feature contributions and summary
    """
    row = df.iloc[row_index:row_index+1].copy()
    baseline_score = float(model.decision_function(row.values)[0])

    contributions = {}
    medians = df.median()

    for i, feat in enumerate(feature_names):
        modified = row.copy()
        modified.iloc[0, i] = medians[feat]
        new_score = float(model.decision_function(modified.values)[0])
        # Positive contribution means this feature pushes toward anomaly
        contributions[feat] = round(baseline_score - new_score, 4)

    # Sort by absolute contribution
    sorted_contributions = dict(
        sorted(contributions.items(), key=lambda x: abs(x[1]), reverse=True)
    )

    # Generate human-readable explanation
    top_features = list(sorted_contributions.items())[:5]
    reasons = []
    for feat, contrib in top_features:
        direction = "increases" if contrib < 0 else "decreases"
        reasons.append(f"'{feat}' {direction} anomaly risk (impact: {abs(contrib):.4f})")

    explanation = {
        'row_index': row_index,
        'baseline_score': baseline_score,
        'feature_contributions': sorted_contributions,
        'top_features': dict(top_features),
        'explanation_text': '; '.join(reasons) if reasons else 'No significant features identified'
    }

    return explanation


def batch_explain(df, model, feature_names, anomaly_indices, max_explanations=50):
    """
    Generate explanations for multiple anomalous rows.
    Limits to max_explanations for performance.
    """
    explanations = []
    indices = anomaly_indices[:max_explanations]

    for idx in indices:
        try:
            exp = explain_prediction(idx, df, model, feature_names)
            explanations.append(exp)
        except Exception as e:
            explanations.append({
                'row_index': idx,
                'error': str(e)
            })

    return explanations
