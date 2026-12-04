"""Reel Engine: headless Reel Studio renderer (video + JSON spec -> finished MP4)."""
__version__ = "1.10.0"

import os as _os
_os.environ.setdefault("GLOG_minloglevel", "2")
_os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
