"""
Data Preprocessing Module
-------------------------
Handles all data cleaning, normalization, and encoding tasks.
Ensures uploaded data is transformed to match the training pipeline.
"""

import pandas as pd
import numpy as np
from sklearn.preprocessing import StandardScaler, LabelEncoder
import json
import io
import re


def load_file(filepath, filename):
    """
    Load uploaded file into a pandas DataFrame.
    Supports CSV, JSON, and TXT (log) files.
    Automatically detects delimiters and formats.
    """
    ext = filename.rsplit('.', 1)[-1].lower()

    if ext == 'csv':
        df = pd.read_csv(filepath)
    elif ext == 'json':
        with open(filepath, 'r') as f:
            data = json.load(f)
        if isinstance(data, list):
            df = pd.DataFrame(data)
        elif isinstance(data, dict):
            # Try common JSON structures
            for key in ['data', 'records', 'results', 'logs', 'events']:
                if key in data and isinstance(data[key], list):
                    df = pd.DataFrame(data[key])
                    break
            else:
                df = pd.DataFrame([data])
        else:
            raise ValueError("Unsupported JSON structure")
    elif ext in ('txt', 'log'):
        df = _parse_log_file(filepath)
    else:
        raise ValueError(f"Unsupported file format: {ext}")

    return df


def _parse_log_file(filepath):
    """
    Parse log/txt files into a DataFrame.
    Attempts multiple parsing strategies:
    1. Tab/comma delimited
    2. Space-delimited with header detection
    3. Raw line parsing with regex for common log formats
    """
    # Try reading as CSV with various delimiters
    for sep in ['\t', ',', '|', ';']:
        try:
            df = pd.read_csv(filepath, sep=sep)
            if len(df.columns) > 1:
                return df
        except Exception:
            continue

    # Try space-delimited
    try:
        df = pd.read_csv(filepath, delim_whitespace=True)
        if len(df.columns) > 1:
            return df
    except Exception:
        pass

    # Parse line by line
    lines = []
    with open(filepath, 'r') as f:
        for line in f:
            line = line.strip()
            if line:
                lines.append({'raw_log': line, 'length': len(line)})

    if lines:
        df = pd.DataFrame(lines)
        # Try to extract numeric patterns
        df['numeric_count'] = df['raw_log'].apply(lambda x: len(re.findall(r'\d+', x)))
        df['special_char_count'] = df['raw_log'].apply(lambda x: len(re.findall(r'[^a-zA-Z0-9\s]', x)))
        return df

    raise ValueError("Could not parse log file")


def preprocess_data(df):
    """
    Full preprocessing pipeline:
    1. Handle missing values (median for numeric, mode for categorical)
    2. Encode categorical variables using LabelEncoder
    3. Normalize numerical features using StandardScaler
    
    Returns:
        processed_df: Cleaned and scaled DataFrame (numeric only)
        feature_names: List of feature column names
        scaler: Fitted StandardScaler instance
        encoders: Dict of fitted LabelEncoders
        original_columns: Original column names before processing
    """
    original_columns = df.columns.tolist()

    # Separate numeric and categorical columns
    numeric_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    categorical_cols = df.select_dtypes(include=['object', 'category']).columns.tolist()

    # Handle datetime columns - extract numeric features
    datetime_cols = df.select_dtypes(include=['datetime64']).columns.tolist()
    for col in categorical_cols[:]:
        try:
            pd.to_datetime(df[col])
            datetime_cols.append(col)
            categorical_cols.remove(col)
        except (ValueError, TypeError):
            pass

    for col in datetime_cols:
        df[col] = pd.to_datetime(df[col], errors='coerce')
        df[f'{col}_hour'] = df[col].dt.hour.fillna(0)
        df[f'{col}_dayofweek'] = df[col].dt.dayofweek.fillna(0)
        numeric_cols.extend([f'{col}_hour', f'{col}_dayofweek'])

    # Drop original datetime columns
    df = df.drop(columns=datetime_cols, errors='ignore')

    # Fill missing numeric values with median
    for col in numeric_cols:
        if col in df.columns:
            df[col] = df[col].fillna(df[col].median())

    # Encode categorical variables
    encoders = {}
    for col in categorical_cols:
        if col in df.columns:
            df[col] = df[col].fillna('UNKNOWN')
            le = LabelEncoder()
            df[col] = le.fit_transform(df[col].astype(str))
            encoders[col] = le
            numeric_cols.append(col)

    # Select only numeric columns
    feature_cols = [c for c in numeric_cols if c in df.columns]
    if not feature_cols:
        raise ValueError("No numeric features found after preprocessing")

    processed_df = df[feature_cols].copy()

    # Scale features
    scaler = StandardScaler()
    scaled_data = scaler.fit_transform(processed_df)
    processed_df = pd.DataFrame(scaled_data, columns=feature_cols)

    return processed_df, feature_cols, scaler, encoders, original_columns


def get_preview(df, n=10):
    """Return first n rows as a list of dicts for preview display."""
    return df.head(n).to_dict(orient='records'), df.columns.tolist(), len(df)
