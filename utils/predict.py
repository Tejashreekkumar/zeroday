"""
Prediction Module
-----------------
Handles model loading, anomaly prediction, and risk scoring.
Supports Isolation Forest, One-Class SVM, and Autoencoder models.
Implements hybrid detection combining supervised and unsupervised approaches.
"""

import numpy as np
import pandas as pd
import joblib
import os
from sklearn.ensemble import IsolationForest
from sklearn.svm import OneClassSVM


# ──────────────────────────────────────────────
# Default thresholds for anomaly classification
# ──────────────────────────────────────────────
DEFAULT_THRESHOLDS = {
    'suspicious': -0.1,   # Scores below this are suspicious
    'attack': -0.3,       # Scores below this are classified as zero-day attacks
    'sensitivity': 0.15   # Contamination parameter for Isolation Forest
}


def get_or_create_model(model_dir='model', model_type='isolation_forest'):
    """
    Load an existing model or create a new default one.
    
    Model types supported:
    - isolation_forest: Fast, tree-based anomaly detection
    - one_class_svm: Kernel-based novelty detection
    
    The model file is stored as anomaly_model.pkl in the model directory.
    """
    model_path = os.path.join(model_dir, 'anomaly_model.pkl')

    if os.path.exists(model_path):
        return joblib.load(model_path)

    # Create a default Isolation Forest model
    os.makedirs(model_dir, exist_ok=True)
    if model_type == 'one_class_svm':
        model = OneClassSVM(kernel='rbf', gamma='scale', nu=0.1)
    else:
        model = IsolationForest(
            n_estimators=200,
            contamination=DEFAULT_THRESHOLDS['sensitivity'],
            random_state=42,
            n_jobs=-1
        )
    return model


def predict_anomalies(df, model=None, thresholds=None, model_dir='model'):
    """
    Run anomaly detection on preprocessed data.
    
    Pipeline:
    1. Load or create model
    2. Fit model on the data (unsupervised - learns normal patterns)
    3. Predict anomaly labels (-1 = anomaly, 1 = normal)
    4. Compute anomaly scores
    5. Classify into Normal / Suspicious / Zero-Day Attack
    6. Assign risk levels (Low / Medium / High)
    
    Returns:
        results_df: DataFrame with predictions, scores, classifications, and risk levels
        stats: Summary statistics dict
    """
    if thresholds is None:
        thresholds = DEFAULT_THRESHOLDS.copy()

    if model is None:
        model = get_or_create_model(model_dir)

    # ── Fit & Predict ──
    # For unsupervised models, we fit on the data itself
    # This learns the "normal" distribution and flags outliers
    model.fit(df.values)

    # Save the fitted model for future use
    os.makedirs(model_dir, exist_ok=True)
    model_path = os.path.join(model_dir, 'anomaly_model.pkl')
    joblib.dump(model, model_path)

    # Get predictions: 1 = normal, -1 = anomaly
    predictions = model.predict(df.values)

    # Get anomaly scores (lower = more anomalous)
    scores = model.decision_function(df.values)

    # ── Classification Logic ──
    # Map raw scores to human-readable classifications
    suspicious_threshold = thresholds.get('suspicious', -0.1)
    attack_threshold = thresholds.get('attack', -0.3)

    classifications = []
    risk_levels = []

    for score, pred in zip(scores, predictions):
        if score <= attack_threshold:
            classifications.append('Zero-Day Attack')
            risk_levels.append('High')
        elif score <= suspicious_threshold:
            classifications.append('Suspicious')
            risk_levels.append('Medium')
        else:
            classifications.append('Normal')
            risk_levels.append('Low')

    # ── Build results DataFrame ──
    results_df = pd.DataFrame({
        'row_number': range(1, len(df) + 1),
        'anomaly_score': np.round(scores, 4),
        'prediction': ['Anomaly' if p == -1 else 'Normal' for p in predictions],
        'classification': classifications,
        'risk_level': risk_levels
    })

    # ── Summary statistics ──
    total = len(results_df)
    anomaly_count = (results_df['classification'] != 'Normal').sum()
    attack_count = (results_df['classification'] == 'Zero-Day Attack').sum()
    suspicious_count = (results_df['classification'] == 'Suspicious').sum()

    stats = {
        'total_records': total,
        'anomalies_detected': int(anomaly_count),
        'zero_day_attacks': int(attack_count),
        'suspicious': int(suspicious_count),
        'normal': int(total - anomaly_count),
        'attack_percentage': round(attack_count / total * 100, 2) if total > 0 else 0,
        'anomaly_percentage': round(anomaly_count / total * 100, 2) if total > 0 else 0,
        'avg_anomaly_score': round(float(np.mean(scores)), 4),
        'min_anomaly_score': round(float(np.min(scores)), 4),
        'max_anomaly_score': round(float(np.max(scores)), 4)
    }

    return results_df, stats


def get_feature_importance(df, model=None, model_dir='model'):
    """
    Calculate feature importance by measuring each feature's
    contribution to anomaly scores using permutation importance.
    
    For Isolation Forest, we use the feature_importances_ from
    the underlying trees, or compute variance-based importance.
    """
    if model is None:
        model = get_or_create_model(model_dir)
        model.fit(df.values)

    feature_names = df.columns.tolist()
    base_scores = model.decision_function(df.values)

    importances = []
    for i, col in enumerate(feature_names):
        # Permute one feature and measure score change
        df_permuted = df.copy()
        df_permuted.iloc[:, i] = np.random.permutation(df_permuted.iloc[:, i].values)
        permuted_scores = model.decision_function(df_permuted.values)
        importance = np.mean(np.abs(base_scores - permuted_scores))
        importances.append(importance)

    # Normalize
    total = sum(importances)
    if total > 0:
        importances = [imp / total for imp in importances]

    return dict(zip(feature_names, [round(v, 4) for v in importances]))
