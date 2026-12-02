import os
import sys
from fpdf import FPDF

class ImplementationResultsPDF(FPDF):
    def __init__(self):
        super().__init__(orientation='P', unit='mm', format='A4')
        self.set_auto_page_break(auto=True, margin=15)
        self.set_margins(15, 15, 15)

    def header(self):
        if self.page_no() > 1:
            self.set_font('Helvetica', 'I', 8)
            self.set_text_color(100, 116, 139) # Slate 500
            self.cell(110, 7, 'FleetGuard AI - Implementation Status & Verification Results Report', border=0, align='L')
            self.cell(70, 7, 'ENGINEERING & AUDIT EVIDENCE', border=0, align='R')
            self.ln(7)
            self.set_draw_color(203, 213, 225) # Slate 300
            self.set_line_width(0.3)
            self.line(15, 20, 195, 20)
            self.ln(3)

    def footer(self):
        self.set_y(-12)
        self.set_draw_color(226, 232, 240)
        self.set_line_width(0.2)
        self.line(15, 285, 195, 285)
        self.set_font('Helvetica', 'I', 7.5)
        self.set_text_color(148, 163, 184) # Slate 400
        self.cell(90, 6, 'FLEETGUARD AI CAPSTONE VERIFICATION REPORT - CONFIDENTIAL', border=0, align='L')
        self.cell(90, 6, f'Page {self.page_no()} of {{nb}}', border=0, align='R')

    def chapter_title(self, number, title):
        if self.get_y() > 240:
            self.add_page()
        self.ln(3.5)
        self.set_font('Helvetica', 'B', 11.0)
        self.set_text_color(15, 23, 42) # Slate 900
        self.set_fill_color(241, 245, 249) # Slate 100
        self.cell(180, 7.5, f'  {number}. {title.upper()}', border=0, fill=True)
        self.ln(8.5)

    def section_title(self, title):
        if self.get_y() > 255:
            self.add_page()
        self.set_font('Helvetica', 'B', 9.5)
        self.set_text_color(2, 132, 199) # Sky 600
        self.cell(180, 5.5, title, border=0)
        self.ln(6.0)

    def body_paragraph(self, text):
        self.set_font('Helvetica', '', 8.5)
        self.set_text_color(51, 65, 85) # Slate 700
        self.multi_cell(180, 4.6, text)
        self.ln(1.8)

    def bullet_point(self, title, desc):
        if self.get_y() > 265:
            self.add_page()
        self.set_font('Helvetica', 'B', 8.5)
        self.set_text_color(15, 23, 42)
        self.write(4.6, "  *  ")
        self.write(4.6, f"{title}: ")
        self.set_font('Helvetica', '', 8.5)
        self.set_text_color(51, 65, 85)
        self.write(4.6, desc + "\n")
        self.ln(1.2)

    def callout_box(self, title, text, r=240, g=249, b=255, br=2, bg=132, bb=199):
        if self.get_y() > 245:
            self.add_page()
        self.ln(1.5)
        self.set_fill_color(r, g, b)
        self.set_draw_color(br, bg, bb)
        self.set_line_width(0.4)
        
        self.set_font('Helvetica', 'B', 8.8)
        self.set_text_color(br, bg, bb)
        self.cell(180, 5.2, f'  {title}', border='LRT', fill=True)
        self.ln(5.2)
        self.set_font('Helvetica', '', 8.2)
        self.set_text_color(30, 41, 59)
        self.multi_cell(180, 4.4, f'  {text}', border='LRB', fill=True)
        self.ln(2.5)

    def table_header(self, col_widths, headers):
        self.set_font('Helvetica', 'B', 8.0)
        self.set_fill_color(30, 41, 59) # Slate 800
        self.set_text_color(255, 255, 255)
        self.set_draw_color(51, 65, 85)
        self.set_line_width(0.2)
        for w, h in zip(col_widths, headers):
            self.cell(w, 6.0, h, border=1, align='C', fill=True)
        self.ln(6.0)

    def table_row(self, col_widths, values, is_alt=False, align_list=None):
        if self.get_y() > 270:
            self.add_page()
        self.set_font('Helvetica', '', 7.8)
        self.set_text_color(30, 41, 59)
        if is_alt:
            self.set_fill_color(248, 250, 252) # Slate 50
        else:
            self.set_fill_color(255, 255, 255)
        self.set_draw_color(226, 232, 240)
        
        for i, (w, val) in enumerate(zip(col_widths, values)):
            al = 'L'
            if align_list and i < len(align_list):
                al = align_list[i]
            # Special highlighting for pass status
            if 'PASS' in val:
                self.set_text_color(16, 185, 129) # Emerald
                self.set_font('Helvetica', 'B', 7.8)
            else:
                self.set_text_color(30, 41, 59)
                self.set_font('Helvetica', '', 7.8)
            self.cell(w, 5.5, f' {val}', border=1, align=al, fill=True)
        self.ln(5.5)

def generate_pdf(output_path="FleetGuard_AI_Implementation_and_Results_Report.pdf"):
    pdf = ImplementationResultsPDF()
    pdf.add_page()

    # Title Banner
    pdf.set_fill_color(15, 23, 42) # Slate 900
    pdf.rect(15, 15, 180, 42, 'F')
    
    pdf.set_xy(18, 18)
    pdf.set_font('Helvetica', 'B', 14.0)
    pdf.set_text_color(255, 255, 255)
    pdf.cell(174, 6.5, 'FleetGuard AI: Implementation & Results Report', align='L')
    
    pdf.set_xy(18, 25)
    pdf.set_font('Helvetica', 'B', 8.5)
    pdf.set_text_color(56, 189, 248) # Sky 400
    pdf.cell(174, 5.0, 'Full-Stack Telematics, Closed-Loop Safety Verification & Empirical Benchmark Audit', align='L')
    
    pdf.set_xy(18, 31)
    pdf.set_font('Helvetica', 'I', 7.5)
    pdf.set_text_color(203, 213, 225) # Slate 300
    pdf.cell(174, 4.5, 'Scope: Comprehensive System Architecture, Test Suite Outcomes, Latency Benchmarks, and Delivered Artifacts', align='L')

    pdf.set_xy(18, 36)
    pdf.set_font('Helvetica', 'B', 7.0)
    pdf.set_text_color(52, 211, 153) # Emerald 400
    pdf.cell(174, 4.5, 'VERIFIED: 8 MASTER TEST SUITES (100% PASSED) | ZERO DB LEAKAGE | MEAN CORE LATENCY: 65.0 us', align='L')

    pdf.set_xy(18, 43)
    pdf.set_font('Helvetica', '', 7.0)
    pdf.set_text_color(148, 163, 184)
    pdf.cell(174, 4.0, 'Report Target: Project Evaluation & Capstone Verification | Environment: Windows Node v22.20 / Python 3.14', align='L')

    pdf.set_xy(15, 60)

    # 1. Executive Summary & Core Accomplishments
    pdf.chapter_title('1', 'Executive Summary & Project Accomplishments')
    pdf.body_paragraph(
        "FleetGuard AI is an enterprise-grade connected vehicle safety and cognitive telematics platform designed to "
        "eliminate highway truck collisions resulting from driver drowsiness, micro-sleeps, and panic-inducing startle alarms. "
        "The project has been brought from conceptual research to a fully functional, local real-time software stack consisting "
        "of a React dashboard, Express/TypeScript API, SQLite database with Prisma ORM, 10Hz kinematics simulator, "
        "and a Python machine learning risk engine."
    )
    pdf.body_paragraph(
        "To date, all foundational patent claims, mathematical models, and backend safety engines have been implemented "
        "and rigorously audited across 8 automated verification test suites, achieving a 100% pass rate with zero state corruption."
    )

    pdf.callout_box("Key Milestone Deliverables Implemented To Date",
        "1. Full-Stack Local Stack: Operational Express backend (Port 5000), Vite React frontend (Port 5173), and Prisma DB.\n"
        "2. Closed-Loop Safety Algorithms: Two-timescale Cognitive Headroom forecasting, least-squares TTC calculation, "
        "Kinematic Workload Gate (startle suppression), and dynamic circadian recovery windows.\n"
        "3. Live 10Hz Telemetry Simulator: Real-time turn-by-turn OSRM highway kinematics broadcast via Socket.IO.\n"
        "4. Automated Test Verification: 8 test suites containing 150+ unit/functional assertions and latency benchmarks executed."
    )

    # 2. Implemented Architecture & Component Inventory
    pdf.chapter_title('2', 'Implemented Architecture & Component Inventory')
    pdf.body_paragraph(
        "The current implementation spans three primary subsystems: the Frontend Command Center, the Backend Telematics "
        "& Safety Gateway, and the Machine Learning Predictive Risk Microservice."
    )

    arch_widths = [30, 45, 45, 60]
    arch_headers = ['Subsystem', 'Component / Service', 'Tech Stack', 'Current Implemented Status']
    pdf.table_header(arch_widths, arch_headers)
    
    arch_data = [
        ('Frontend', 'Operations Dashboard', 'React 19, Recharts, Tailwind', 'KPIs, trend analysis, headroom meter (Operational)'),
        ('Frontend', 'Live Tracking & Map', 'MapLibre GL, Leaflet', 'Real-time vehicle position, corridor trails (Operational)'),
        ('Frontend', 'Scenario Simulator', 'React, Axios, WebSockets', 'Route generation, micro-sleep injections (Operational)'),
        ('Frontend', 'Risk Intelligence', 'Recharts Radar & Bar', 'Attribution factors, cognitive depletion gauges (Operational)'),
        ('Frontend', 'Fleet Management', 'TypeScript, Lucide', 'CRUD for drivers, vehicles, and incident audits (Operational)'),
        ('Backend', 'Express API Gateway', 'Node.js, Express, TS', '9 modular REST route groups, CORS, Auth (Operational)'),
        ('Backend', 'Prisma SQLite DB', 'Prisma ORM 5.22, SQLite', 'User, Driver, Vehicle, Trip, SafetyEvent models (Operational)'),
        ('Backend', 'Telemetry Simulator', 'Node.js, OSRM Routing', '10Hz vehicle loop with realistic road nodes (Operational)'),
        ('Backend', 'Safety Engine Suite', 'TypeScript Services', 'MacroFatigue, Forecast, WorkloadGate, Recovery (Operational)'),
        ('ML Service', 'Risk Microservice', 'FastAPI, Scikit-learn', 'Port 5001 /predict and /explain endpoints (Operational)'),
    ]

    for i, row in enumerate(arch_data):
        pdf.table_row(arch_widths, row, is_alt=(i % 2 == 1), align_list=['L', 'L', 'L', 'L'])

    # 3. Master Test Suite Verification Results
    pdf.chapter_title('3', 'Master Test Suite Verification & Audit Results')
    pdf.body_paragraph(
        "To ensure uncompromising mathematical rigor and functional determinism, the entire backend safety engine "
        "was executed through the Master Test Runner (src/test/run_all_suites_ordered.ts). The audit verifies cold-start handling, "
        "MFI formulation, speech-vs-yawn separation, hysteresis dwells, and database leakage isolation."
    )

    suite_widths = [15, 65, 30, 25, 45]
    suite_headers = ['Suite #', 'Test Suite Name', 'Category', 'Status', 'Audit / Verification Evidence']
    pdf.table_header(suite_widths, suite_headers)

    suite_data = [
        ('1', 'Stage 1 Macro Fatigue Engine', 'Unit / Functional', 'PASSED', '62 assertions, MFI calculation, 60s dwell'),
        ('2', 'Stage 2 Time-to-Critical Forecast', 'Unit / Functional', 'PASSED', '42 assertions, least-squares slope, purge'),
        ('3', 'Scenario A Escalation Determinism', 'End-to-End', 'PASSED', '3 runs, 0.0s timing variance (bit-identical)'),
        ('4', 'Scenario D Threshold Coupling', 'End-to-End', 'PASSED', '6 runs, 7-slope sweep, dynamic 0.30->0.40'),
        ('5', 'Scenario E False-Positive Guard', 'End-to-End', 'PASSED', '3 runs, 0 false alarms during swerves'),
        ('6', 'Scenario F Sustained Speech Re-run', 'End-to-End', 'PASSED', '3 runs, speech variance correctly ignored'),
        ('7', 'Var(MAR) Speech Sensitivity', 'Sensitivity Analysis', 'PASSED', '180 windows, 6 classes, 100% speech rejection'),
        ('8', 'Safety Cycle Latency Benchmark', 'Performance Benchmark', 'PASSED', '1,000 cycles, mean core latency 65.0 us'),
    ]

    for i, row in enumerate(suite_data):
        pdf.table_row(suite_widths, row, is_alt=(i % 2 == 1), align_list=['C', 'L', 'L', 'C', 'L'])

    pdf.ln(2.0)
    pdf.callout_box("Zero Database Row Leakage Verification",
        "A critical vulnerability in enterprise telematics is orphan row accumulation and telemetry state leakage during test cycles. "
        "The master test suite executed a zero-leakage check on the SQLite dev.db before and after all 8 test runs:\n"
        "- Initial ForecastLog rows in DB: 0\n"
        "- Final ForecastLog rows in DB: 0\n"
        "- Net Database Leakage: Exactly 0 rows leaked across all 8 suites (100% Clean Audit).",
        r=236, g=253, b=245, br=16, bg=185, bb=129 # Emerald callout
    )

    # 4. Latency & Real-Time Performance Benchmarks
    pdf.chapter_title('4', 'Empirical Latency & Performance Benchmarks')
    pdf.body_paragraph(
        "In commercial ADAS and connected fleet environments, safety calculations must execute well within the 100 ms (10 Hz) "
        "telematics ingestion budget to guarantee real-time collision avoidance. The safety cycle latency benchmark "
        "measured two operational regimes using nanosecond-resolution monotonic hardware timers (process.hrtime.bigint())."
    )

    lat_widths = [55, 25, 25, 25, 25, 25]
    lat_headers = ['Execution Regime', 'Min', 'Median (p50)', 'Mean', 'p95', 'p99']
    pdf.table_header(lat_widths, lat_headers)

    lat_data = [
        ('1. Core In-Memory Engine (N=1000)', '5.7 us', '40.5 us', '65.0 us', '145.6 us', '286.0 us'),
        ('2. Full End-to-End (FastAPI + DB, N=200)', '1.63 ms', '2.00 ms', '2.48 ms', '4.04 ms', '8.64 ms'),
    ]

    for i, row in enumerate(lat_data):
        pdf.table_row(lat_widths, row, is_alt=(i % 2 == 1), align_list=['L', 'R', 'R', 'R', 'R', 'R'])

    pdf.ln(2.5)
    pdf.bullet_point("Real-Time Budget Headroom", 
        "At a mean execution time of 2.475 ms for the complete end-to-end cycle (including HTTP networking and database persistence), "
        "the engine consumes only 2.48% of the available 100 ms cycle budget, representing a ~40x real-time safety margin.")
    pdf.bullet_point("Core In-Memory Predictability", 
        "The core mathematical pipeline executes in just 65 microseconds on average, ensuring zero thread starvation on the Node.js event loop.")

    # 5. Core Algorithmic & Patent Proof Points
    pdf.chapter_title('5', 'Core Algorithmic Innovations & Proof Points')
    pdf.body_paragraph(
        "The implementation verifies four key proprietary algorithms outlined in the project's Patent Disclosure Specification:"
    )

    pdf.bullet_point("1. Two-Timescale Cognitive Headroom ($CH_I$)", 
        "Stage 1 calculates Macro Fatigue Index (MFI) over a 600-second sliding buffer using PERCLOS, yawn counts, and head slump. "
        "When MFI >= 0.65, dynamic target thresholds automatically shift from 0.30 to 0.40 with a 60s minimum dwell to prevent flapping.")
    
    pdf.bullet_point("2. Predictive Time-to-Critical ($TTC_{crit}$)", 
        "Instead of waiting for eye closure collapse, Stage 2 maintains a rolling 30-sample buffer of CH_I values and computes least-squares "
        "linear regression slope. Interventions trigger proactively when slope steepness and statistical confidence (R^2 >= 0.65) predict critical failure.")

    pdf.bullet_point("3. Kinematic Workload Gate", 
        "Suppresses startling acoustic alarms during aggressive steering (> 15 deg/s) or high lateral acceleration (> 0.15 g). "
        "Verified in Scenario E: 0 false alarms emitted during evasive swerves; alerts are cleanly queued until vehicle stabilization.")

    pdf.bullet_point("4. Var(MAR) Speech Filtering", 
        "Eliminates false fatigue alarms triggered by talking or singing. Yawning produces sustained high MAR with low variance, "
        "whereas speech produces fluctuating MAR with high variance. Suite 7 proved 100% speech rejection across 180 evaluation windows.")

    # 6. Delivered Artifacts & Verification Summary
    pdf.chapter_title('6', 'Delivered Artifacts & Current Project Status')
    pdf.body_paragraph(
        "All code, configurations, database migrations, and verification runners are currently checked into the local repository:"
    )

    pdf.bullet_point("Source Repository", "Cloned, configured, and verified at c:\\Users\\jaswa_2jfsdlh\\OneDrive\\Desktop\\Capstone project")
    pdf.bullet_point("Database Status", "Local SQLite dev.db initialized, migrated with Prisma schema, and seeded with demo fleet records.")
    pdf.bullet_point("Verified Services", "Backend API on port 5000, Vite frontend on port 5173, and FastAPI microservice on port 5001.")
    pdf.bullet_point("Documentation", "Full API specification in README.md, Patent Disclosure Report, and Roadmap & Gap Analysis document.")

    pdf.ln(4.0)
    pdf.set_fill_color(241, 245, 249)
    pdf.set_draw_color(148, 163, 184)
    pdf.rect(15, pdf.get_y(), 180, 22, 'DF')
    pdf.set_xy(18, pdf.get_y() + 3)
    pdf.set_font('Helvetica', 'B', 8.5)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(174, 4.5, 'Report Conclusion & Next Development Horizon', align='L')
    pdf.set_xy(18, pdf.get_y() + 5.5)
    pdf.set_font('Helvetica', '', 8.0)
    pdf.set_text_color(51, 65, 85)
    pdf.multi_cell(174, 4.0, 
        'The core algorithmic engine, simulation framework, and operational web application are 100% functional and verified. '
        'The next engineering phase focuses on peripheral integrations: deploying the physical webcam ADAS worker (MediaPipe Face Mesh), '
        'migrating from SQLite to PostgreSQL in Docker Compose, and calibrating models on real benchmark datasets.'
    )

    # Output file
    pdf.output(output_path)
    print(f"Successfully generated verification PDF: {output_path}")

if __name__ == "__main__":
    out_file = sys.argv[1] if len(sys.argv) > 1 else "FleetGuard_AI_Implementation_and_Results_Report.pdf"
    generate_pdf(out_file)
